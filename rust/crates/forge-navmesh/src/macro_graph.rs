//! Stage 6 — Tier-2 De-Cliqued Sparse Region-Portal Macro Graph.
//!
//! Aligned 1-to-1 with `10x10` ADT macro cells (`533.33 yd`, `MACRO_SPAN = 10`):
//! - Groups cross-cell border crossings by intra-cell connected component pair `(comp_a, comp_b)`
//!   and merges contiguous open-field edges into 1–2 portals per component pair (splitting on
//!   span > 180 yd, height jump > 4 yd, or land/water/road/hub transition)
//! - Promotes all lift landings and curated/telemetry off-mesh endpoints into macro nodes
//! - Solves intra-cell paths in parallel (`rayon`) under the 6 extremal player-weight profiles
//!   and retains the Pareto-undominated set of 8-class distance vectors + zone mixes
//! - Builds `mRevOff` + `mRevEdges` for O(1) reverse `FindMany`
//! - Precomputes 12-landmark Style-Tight Directed ALT tables (`dFrom`, `dTo` as `u16_be`)
//!   for all 4 styles (`fastest`, `balanced`, `roads`, `safest`) using exact integer lower-bound
//!   edge weights so ALT is 100% mathematically admissible and consistent with zero rounding error.

use crate::codec::{border_edges_clip_slab, BorderException};
use crate::cost::{
	attr, macro_cell_of_tile, macro_edge_flags, macro_node_flags, move_type, tile_key, voxel_to_world, wrng_area, ALL_STYLES, CHUNK_SPAN, HANG_UPHILL_MULT, HANG_UPHILL_TAN, HUB_PENALTY, MACRO_SPAN,
};
use crate::offmesh::OffMeshLink;
use crate::overlay::ContinentOverlays;
use crate::telemetry::TelemetryHazard;
use crate::wrng::{border_edge_side, opposite_side, side_delta, WrngContinent};
use rayon::prelude::*;
use rustc_hash::{FxHashMap, FxHashSet};
use std::cmp::Ordering;
use std::collections::{BTreeMap, BinaryHeap};

pub const MACRO_MAGIC: &[u8; 4] = b"PMAC";
pub const MACRO_VERSION: u8 = 1;
pub const MAX_LANDMARKS: usize = 8;

/// One macro node (`20 B` in `mNodes`).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct MacroNode {
	/// 1-based byte offset into `mEdges`.
	pub edge_byte_off: u32,
	pub out_deg: u8,
	pub node_flags: u8,
	pub zone_id: u16,
	pub tx: i16,
	pub ty: i16,
	/// 1-based polygon index (`1..=np`) in `(tx, ty)`.
	pub poly: u16,
	/// Quantized world X: `wx = origWx + qx * 0.5`.
	pub qx: u16,
	/// Quantized world Y: `wy = origWy + qy * 0.5`.
	pub qy: u16,
	/// Quantized world Z: `wz = qz * 0.25`.
	pub qz: i16,
}

impl MacroNode {
	#[inline]
	pub fn world(&self, orig_wx: f64, orig_wy: f64) -> [f64; 3] {
		[orig_wx + self.qx as f64 * 0.5, orig_wy + self.qy as f64 * 0.5, self.qz as f64 * 0.25]
	}
}

/// One Pareto directed macro edge (`9 + 2*popcount(class_mask) + (isSpecial?2:0)` bytes).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct MacroEdge {
	/// 1-based destination node index (`1..=nNodes`).
	pub dst_node: u16,
	/// Total geometric yards in `0.5 yd` ticks.
	pub yards_half: u16,
	/// `0` = single zone `zone(u)`, else second `uiMapID`.
	pub zone2: u16,
	/// `255` = 100% in `zone(u)`, else `f1 = zone1_frac / 255.0`.
	pub zone1_frac: u8,
	pub edge_flags: u8,
	pub class_mask: u8,
	/// Distance in `0.5 yd` ticks for each of the 8 slots (`0=norm, 1=road, 2=gentle, 3=steep, 4=indoor, 5=water, 6=hubA, 7=hubH`).
	pub dist_half: [u16; 8],
	/// Extra fixed cost in `0.5 yd` ticks (emitted only if `edge_flags & 7 != 0`).
	pub extra_cost_half: u16,
}

impl MacroEdge {
	/// Serialized byte length of this Pareto edge record.
	#[inline]
	pub fn byte_len(&self) -> usize {
		9 + (self.class_mask.count_ones() as usize) * 2 + if (self.edge_flags & macro_edge_flags::SPECIAL_MASK) != 0 { 2 } else { 0 }
	}

	/// Price this edge using an 8-slot weight vector and zone danger multiplier (exact match to `MacroGraph.lua`).
	#[inline]
	pub fn price(&self, weights: &[f64; 8], d_zone1: f64, d_zone2: f64) -> f64 {
		let mut road_cost = 0.0;
		let mut non_road_cost = 0.0;
		for c in 0..8 {
			if (self.class_mask & (1u8 << c)) != 0 {
				let v = (self.dist_half[c] as f64 * 0.5) * weights[c];
				if c == 1 {
					road_cost += v;
				} else {
					non_road_cost += v;
				}
			}
		}
		let extra = if (self.edge_flags & macro_edge_flags::SPECIAL_MASK) != 0 { self.extra_cost_half as f64 * 0.5 } else { 0.0 };
		let d_eff = if self.zone2 == 0 || self.zone1_frac == 255 {
			d_zone1
		} else {
			let f1 = self.zone1_frac as f64 / 255.0;
			f1 * d_zone1 + (1.0 - f1) * d_zone2
		};
		let d_road = if d_eff > 3.0 && d_eff <= 20.0 { 3.0 } else { d_eff };
		road_cost * d_road + non_road_cost * d_eff + extra
	}

	/// True when this macro edge carries nonzero water distance (slot 5).
	#[inline]
	pub fn has_water_dist(&self) -> bool {
		(self.class_mask & (1u8 << 5)) != 0
	}

	/// Exact integer lower-bound weight for style `s` (used for 100%-admissible directed ALT).
	#[inline]
	pub fn alt_lb_int(&self, style_idx: usize) -> u32 {
		let w = ALL_STYLES[style_idx].macro_lb_weights();
		let mut base = 0.0;
		for c in 0..8 {
			if (self.class_mask & (1u8 << c)) != 0 {
				base += (self.dist_half[c] as f64 * 0.5) * w[c];
			}
		}
		let extra = if (self.edge_flags & macro_edge_flags::SPECIAL_MASK) != 0 { self.extra_cost_half as f64 * 0.5 } else { 0.0 };
		(base + extra).floor().max(0.0) as u32
	}
}

/// One cell directory entry (`8 B`, sorted ascending by `chunk_key`).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct MacroCellDir {
	pub chunk_key: u32,
	/// 1-based first node index (`1..=nNodes`).
	pub first_node: u16,
	pub count: u16,
}

/// Complete Tier-2 Macro Graph (in-memory representation + binary encoder/decoder).
#[derive(Clone, Debug)]
pub struct MacroGraph {
	pub n_landmarks: u8,
	pub n_styles: u8,
	/// Micro-tiles per macro cell side (encoded in PMAC header byte 8; `10` = 1 WoW ADT).
	pub macro_span: u8,
	pub nodes: Vec<MacroNode>,
	/// Raw packed `mEdges` stream.
	pub m_edges: Vec<u8>,
	pub n_edges: u32,
	/// Reverse adjacency CSR (`nNodes + 1` entries, 0-based into `rev_edges`).
	pub rev_off: Vec<u32>,
	/// Reverse edges: `(src_node_1based, fwd_edge_byte_off_1based)`.
	pub rev_edges: Vec<(u16, u32)>,
	/// Sorted chunk directory.
	pub cell_dir: Vec<MacroCellDir>,
	/// Packed `mAlt` raw big-endian `u16` bytes:
	/// `n_styles * n_landmarks * 2 * 2 * n_nodes` bytes.
	pub m_alt: Vec<u8>,
}

#[derive(Clone, Copy, Debug, Default)]
pub struct MacroStats {
	pub nodes: usize,
	pub edges: usize,
	pub cells: usize,
	pub landmarks: usize,
	pub raw_bytes: usize,
	pub zlib_bytes: usize,
}

/// Decode one Pareto edge at 1-based offset `off1` inside `m_edges`. Returns `(edge, next_off1)`.
#[inline]
pub fn decode_macro_edge(m_edges: &[u8], off1: usize) -> Result<(MacroEdge, usize), String> {
	let o = off1.checked_sub(1).ok_or("macro: 0 offset in mEdges")?;
	if o + 9 > m_edges.len() {
		return Err("macro: truncated edge header".into());
	}
	let u16le = |k: usize| u16::from_le_bytes([m_edges[k], m_edges[k + 1]]);
	let dst_node = u16le(o);
	let yards_half = u16le(o + 2);
	let zone2 = u16le(o + 4);
	let zone1_frac = m_edges[o + 6];
	let edge_flags = m_edges[o + 7];
	let class_mask = m_edges[o + 8];
	let mut cur = o + 9;
	let mut dist_half = [0u16; 8];
	for c in 0..8 {
		if (class_mask & (1u8 << c)) != 0 {
			if cur + 2 > m_edges.len() {
				return Err("macro: truncated edge class distances".into());
			}
			dist_half[c] = u16le(cur);
			cur += 2;
		}
	}
	let extra_cost_half = if (edge_flags & macro_edge_flags::SPECIAL_MASK) != 0 {
		if cur + 2 > m_edges.len() {
			return Err("macro: truncated edge extraCostHalfYd".into());
		}
		let v = u16le(cur);
		cur += 2;
		v
	} else {
		0
	};
	Ok((MacroEdge { dst_node, yards_half, zone2, zone1_frac, edge_flags, class_mask, dist_half, extra_cost_half }, cur + 1))
}

fn push_macro_edge(out: &mut Vec<u8>, e: &MacroEdge) {
	out.extend_from_slice(&e.dst_node.to_le_bytes());
	out.extend_from_slice(&e.yards_half.to_le_bytes());
	out.extend_from_slice(&e.zone2.to_le_bytes());
	out.push(e.zone1_frac);
	out.push(e.edge_flags);
	out.push(e.class_mask);
	for c in 0..8 {
		if (e.class_mask & (1u8 << c)) != 0 {
			out.extend_from_slice(&e.dist_half[c].to_le_bytes());
		}
	}
	if (e.edge_flags & macro_edge_flags::SPECIAL_MASK) != 0 {
		out.extend_from_slice(&e.extra_cost_half.to_le_bytes());
	}
}

impl MacroGraph {
	/// Serialize into the exact `"PMAC"` binary blob.
	pub fn encode(&self) -> Vec<u8> {
		let n_nodes = self.nodes.len();
		let n_cells = self.cell_dir.len();
		let total = 24 + n_nodes * 20 + self.m_edges.len() + (n_nodes + 1) * 4 + self.rev_edges.len() * 6 + n_cells * 8 + self.m_alt.len();
		let mut out = Vec::with_capacity(total);

		// 24-byte Header.
		out.extend_from_slice(MACRO_MAGIC);
		out.push(MACRO_VERSION);
		out.push(self.n_landmarks);
		out.push(self.n_styles);
		out.push(self.macro_span); // header byte 8: macroSpan (0 in legacy blobs -> defaults to chunkSpan=5)
		out.extend_from_slice(&(n_nodes as u32).to_le_bytes());
		out.extend_from_slice(&self.n_edges.to_le_bytes());
		out.extend_from_slice(&(n_cells as u32).to_le_bytes());
		out.extend_from_slice(&(self.m_edges.len() as u32).to_le_bytes());

		// 1. mNodes (20 B * nNodes).
		for n in &self.nodes {
			out.extend_from_slice(&n.edge_byte_off.to_le_bytes());
			out.push(n.out_deg);
			out.push(n.node_flags);
			out.extend_from_slice(&n.zone_id.to_le_bytes());
			out.extend_from_slice(&n.tx.to_le_bytes());
			out.extend_from_slice(&n.ty.to_le_bytes());
			out.extend_from_slice(&n.poly.to_le_bytes());
			out.extend_from_slice(&n.qx.to_le_bytes());
			out.extend_from_slice(&n.qy.to_le_bytes());
			out.extend_from_slice(&n.qz.to_le_bytes());
		}

		// 2. mEdges.
		out.extend_from_slice(&self.m_edges);

		// 3. mRevOff + mRevEdges.
		for &off in &self.rev_off {
			out.extend_from_slice(&off.to_le_bytes());
		}
		for &(src, fwd_off) in &self.rev_edges {
			out.extend_from_slice(&src.to_le_bytes());
			out.extend_from_slice(&fwd_off.to_le_bytes());
		}

		// 4. mCellDir (8 B * nCells).
		for c in &self.cell_dir {
			out.extend_from_slice(&c.chunk_key.to_le_bytes());
			out.extend_from_slice(&c.first_node.to_le_bytes());
			out.extend_from_slice(&c.count.to_le_bytes());
		}

		// 5. mAlt.
		out.extend_from_slice(&self.m_alt);
		debug_assert_eq!(out.len(), total);
		out
	}

	/// Decode from the exact `"PMAC"` binary blob.
	pub fn decode(buf: &[u8]) -> Result<Self, String> {
		if buf.len() < 24 || &buf[0..4] != MACRO_MAGIC {
			return Err("macro: bad magic or short header".into());
		}
		if buf[4] != MACRO_VERSION {
			return Err(format!("macro: unsupported version {}", buf[4]));
		}
		let n_landmarks = buf[5];
		let n_styles = buf[6];
		let macro_span = if buf[7] > 0 { buf[7] } else { CHUNK_SPAN as u8 };
		let u32le = |o: usize| u32::from_le_bytes([buf[o], buf[o + 1], buf[o + 2], buf[o + 3]]);
		let u16le = |o: usize| u16::from_le_bytes([buf[o], buf[o + 1]]);
		let i16le = |o: usize| i16::from_le_bytes([buf[o], buf[o + 1]]);
		let n_nodes = u32le(8) as usize;
		let n_edges = u32le(12);
		let n_cells = u32le(16) as usize;
		let m_edges_len = u32le(20) as usize;

		let alt_len = (n_styles as usize) * (n_landmarks as usize) * 2 * 2 * n_nodes;
		let need = 24 + n_nodes * 20 + m_edges_len + (n_nodes + 1) * 4 + (n_edges as usize) * 6 + n_cells * 8 + alt_len;
		if buf.len() < need {
			return Err(format!("macro: truncated blob: have {}, need {need}", buf.len()));
		}
		let mut off = 24usize;
		let mut nodes = Vec::with_capacity(n_nodes);
		for _ in 0..n_nodes {
			nodes.push(MacroNode {
				edge_byte_off: u32le(off),
				out_deg: buf[off + 4],
				node_flags: buf[off + 5],
				zone_id: u16le(off + 6),
				tx: i16le(off + 8),
				ty: i16le(off + 10),
				poly: u16le(off + 12),
				qx: u16le(off + 14),
				qy: u16le(off + 16),
				qz: i16le(off + 18),
			});
			off += 20;
		}
		let m_edges = buf[off..off + m_edges_len].to_vec();
		off += m_edges_len;
		let mut rev_off = Vec::with_capacity(n_nodes + 1);
		for _ in 0..=n_nodes {
			rev_off.push(u32le(off));
			off += 4;
		}
		let mut rev_edges = Vec::with_capacity(n_edges as usize);
		for _ in 0..(n_edges as usize) {
			let src = u16le(off);
			let fwd = u32le(off + 2);
			rev_edges.push((src, fwd));
			off += 6;
		}
		let mut cell_dir = Vec::with_capacity(n_cells);
		for _ in 0..n_cells {
			cell_dir.push(MacroCellDir { chunk_key: u32le(off), first_node: u16le(off + 4), count: u16le(off + 6) });
			off += 8;
		}
		let m_alt = buf[off..off + alt_len].to_vec();
		Ok(Self { n_landmarks, n_styles, macro_span, nodes, m_edges, n_edges, rev_off, rev_edges, cell_dir, m_alt })
	}

	/// Read `dFrom(L_k, u)` and `dTo(u, L_k)` for 0-based `style`, `lm`, and 1-based `node`.
	#[inline]
	pub fn alt_dist(&self, style: usize, lm: usize, node1: u16) -> (u16, u16) {
		let n = self.nodes.len();
		let nl = self.n_landmarks as usize;
		let base = (style * nl + lm) * 4 * n;
		let o = (node1 as usize - 1) * 2;
		let df = u16::from_be_bytes([self.m_alt[base + o], self.m_alt[base + o + 1]]);
		let dt = u16::from_be_bytes([self.m_alt[base + 2 * n + o], self.m_alt[base + 2 * n + o + 1]]);
		(df, dt)
	}

	/// Binary search `cell_dir` for `chunk_key`, returning 1-based inclusive node range `(first, count)`.
	#[inline]
	pub fn chunk_nodes(&self, chunk_key: u32) -> Option<(u16, u16)> {
		self.cell_dir.binary_search_by_key(&chunk_key, |c| c.chunk_key).ok().map(|i| (self.cell_dir[i].first_node, self.cell_dir[i].count))
	}

	/// Iterate outgoing Pareto edges of 1-based node `u1`.
	pub fn out_edges(&self, u1: u16) -> Vec<MacroEdge> {
		let node = &self.nodes[u1 as usize - 1];
		let mut out = Vec::with_capacity(node.out_deg as usize);
		let mut off1 = node.edge_byte_off as usize;
		for _ in 0..node.out_deg {
			if let Ok((e, next)) = decode_macro_edge(&self.m_edges, off1) {
				out.push(e);
				off1 = next;
			} else {
				break;
			}
		}
		out
	}

	/// Encode `D.macroHazards` (`6 B` per affected macro edge sorted by `fwdEdgeByteOff`).
	pub fn encode_macro_hazards(&self, orig_wx: f64, orig_wy: f64, hazards: &[TelemetryHazard]) -> Vec<u8> {
		if hazards.is_empty() || self.nodes.is_empty() {
			return Vec::new();
		}
		let mut rows: Vec<(u32, u8, u8)> = Vec::new();
		for (ui, u) in self.nodes.iter().enumerate() {
			let uw = u.world(orig_wx, orig_wy);
			let mut off1 = u.edge_byte_off as usize;
			for _ in 0..u.out_deg {
				let cur_off1 = off1 as u32;
				let Ok((e, next)) = decode_macro_edge(&self.m_edges, off1) else { break };
				off1 = next;
				let vw = self.nodes[e.dst_node as usize - 1].world(orig_wx, orig_wy);
				let mx = 0.5 * (uw[0] + vw[0]);
				let my = 0.5 * (uw[1] + vw[1]);
				let mz = 0.5 * (uw[2] + vw[2]);
				let mut best: Option<(u8, u8)> = None;
				for h in hazards {
					let d2 = (mx - h.wx).powi(2) + (my - h.wy).powi(2);
					let r = h.radius + 20.0;
					if d2 <= r * r && (mz - h.wz).abs() <= 15.0 {
						let mut sf = h.severity.clamp(1, 15) & 0x0F;
						if h.elite {
							sf |= 0x10;
						}
						if h.road_ambient {
							sf |= 0x20;
						}
						if best.is_none_or(|b| (h.max_level, sf & 0x0F) > (b.0, b.1 & 0x0F)) {
							best = Some((h.max_level.clamp(1, 65), sf));
						}
					}
				}
				if let Some((ml, sf)) = best {
					rows.push((cur_off1, ml, sf));
				}
			}
			let _ = ui;
		}
		rows.sort_by_key(|r| r.0);
		let mut out = Vec::with_capacity(rows.len() * 6);
		for (off1, ml, sf) in rows {
			out.extend_from_slice(&off1.to_le_bytes());
			out.push(ml);
			out.push(sf);
		}
		out
	}
}

/// 6 extremal player-weight vectors for Pareto intra-chunk edge discovery.
/// `[norm, road, gentle, steep, indoor, water, hubA, hubH]`.
const PARETO_EXTREMES: [[f64; 8]; 6] = [
	[1.0, 1.0, 1.0, 1.2, 2.0, 1.0, 1.0, 1.0],         // 0: Fastest + WaterWalk
	[1.0, 1.0, 1.0, 1.2, 2.0, 3.0, 1.0, 1.0],         // 1: Fastest + EpicMountSwim
	[1.0, 0.5, 1.6, 4.0, 2.0, 2.0, 1.0, 1.0],         // 2: Roads / Safest
	[1.0, 0.8, 1.3, 2.5, 2.0, 2.0, 1.0, HUB_PENALTY], // 3: Alliance-Safe
	[1.0, 0.8, 1.3, 2.5, 2.0, 2.0, HUB_PENALTY, 1.0], // 4: Horde-Safe
	[1.0, 0.8, 1.3, 2.5, 2.0, 2.0, 1.0, 1.0],         // 5: Balanced
];

#[derive(Clone, Copy)]
struct HeapItem {
	cost: f64,
	node: u32,
}

impl PartialEq for HeapItem {
	fn eq(&self, other: &Self) -> bool {
		self.cost == other.cost && self.node == other.node
	}
}
impl Eq for HeapItem {}
impl PartialOrd for HeapItem {
	fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
		Some(self.cmp(other))
	}
}
impl Ord for HeapItem {
	fn cmp(&self, other: &Self) -> Ordering {
		other.cost.total_cmp(&self.cost).then_with(|| other.node.cmp(&self.node))
	}
}

#[derive(Clone, Copy)]
struct IntHeapItem {
	cost: u32,
	node: u16,
}
impl PartialEq for IntHeapItem {
	fn eq(&self, other: &Self) -> bool {
		self.cost == other.cost && self.node == other.node
	}
}
impl Eq for IntHeapItem {}
impl PartialOrd for IntHeapItem {
	fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
		Some(self.cmp(other))
	}
}
impl Ord for IntHeapItem {
	fn cmp(&self, other: &Self) -> Ordering {
		other.cost.cmp(&self.cost).then_with(|| other.node.cmp(&self.node))
	}
}

// The macro graph has no polygon geometry at runtime. Carry the Hardcore
// veto in a spare edge flag without changing the length of a format 6 edge.
fn slide_flag(t: &crate::wrng::RawTile, pi: usize) -> u8 {
	if t.polys[pi].area == wrng_area::RUTSCH && crate::overlay::poly_slope_deg(t, 0.0, 0.0, pi) > 60.0 {
		macro_edge_flags::STEEP_SLIDE
	} else {
		0
	}
}

/// Map a polygon's `attr` byte to one of the 8 macro distance slots (`0..=7`).
#[inline]
fn poly_macro_slot(attr_byte: u8) -> (usize, u8) {
	let mut ef = 0u8;
	if (attr_byte & attr::HUB_ALLIANCE) != 0 {
		ef |= macro_edge_flags::ALLY_HUB;
	}
	if (attr_byte & attr::HUB_HORDE) != 0 {
		ef |= macro_edge_flags::HORDE_HUB;
	}
	let bc = attr::base_class(attr_byte);
	if bc == attr::WATER {
		ef |= macro_edge_flags::HAS_WATER;
	}
	let slot = if (attr_byte & attr::HUB_ALLIANCE) != 0 {
		6
	} else if (attr_byte & attr::HUB_HORDE) != 0 {
		7
	} else {
		match bc {
			attr::ROAD => 1,
			attr::GENTLE => 2,
			attr::STEEP => 3,
			attr::INDOOR => 4,
			attr::WATER => 5,
			_ => 0, // NORMAL, CITY, RESERVED
		}
	};
	(slot, ef)
}

/// Cross-tile ground link between two tiles (computed once via dynamic slab rule + exceptions).
#[derive(Clone, Copy)]
struct TileBorderLink {
	src_poly: u16, // 0-based
	dst_ti: usize,
	dst_poly: u16, // 0-based
	side: u8,
	pa: [f64; 3],
	pb: [f64; 3],
	mid: [f64; 3],
	span_pos: f64,
}

/// Find all cross-tile ground border links across `mesh` (slab rule + border exceptions) in parallel.
fn compute_all_cross_tile_links(mesh: &WrngContinent, border_ex: &[Vec<BorderException>]) -> Vec<Vec<TileBorderLink>> {
	(0..mesh.tiles.len())
		.into_par_iter()
		.map(|ti| {
			let t = &mesh.tiles[ti];
			let mut out = Vec::new();
			let mut seen: FxHashSet<(u16, usize, u16)> = FxHashSet::default();

			// Pre-collect border edges of the 4 cardinal neighbor tiles.
			let mut nbr_edges: [Option<(usize, Vec<(u16, u8, u8, f64, f64, bool)>)>; 4] = [None, None, None, None];
			for (si, side) in [0u8, 2, 4, 6].iter().copied().enumerate() {
				let (dtx, dty) = side_delta(side).unwrap();
				if let Some(&nti) = mesh.by_key.get(&tile_key(t.tx + dtx, t.ty + dty)) {
					let nt = &mesh.tiles[nti];
					let opp = opposite_side(side);
					let mut list = Vec::new();
					for (npi, npoly) in nt.polys.iter().enumerate() {
						let nv = npoly.verts.len();
						for ne in 0..nv {
							let na = nt.verts[npoly.verts[ne] as usize];
							let nb = nt.verts[npoly.verts[(ne + 1) % nv] as usize];
							if let Some((os, blo, bhi)) = border_edge_side(na, nb) {
								if os == opp {
									let asc = if os == 0 || os == 4 { na.gz <= nb.gz } else { na.gx <= nb.gx };
									let zb0 = voxel_to_world(mesh.orig_wx, mesh.orig_wy, nt.tx, nt.ty, nt.z_base, na.gx, na.gz, na.gy)[2];
									let zb1 = voxel_to_world(mesh.orig_wx, mesh.orig_wy, nt.tx, nt.ty, nt.z_base, nb.gx, nb.gz, nb.gy)[2];
									list.push((npi as u16, blo, bhi, zb0, zb1, asc));
								}
							}
						}
					}
					nbr_edges[si] = Some((nti, list));
				}
			}

			for (pi, p) in t.polys.iter().enumerate() {
				let nv = p.verts.len();
				for e in 0..nv {
					let va = t.verts[p.verts[e] as usize];
					let vb = t.verts[p.verts[(e + 1) % nv] as usize];
					let Some((side, alo, ahi)) = border_edge_side(va, vb) else { continue };
					let si = (side >> 1) as usize;
					let Some((nti, ref nlist)) = nbr_edges[si] else { continue };
					let a_asc = if side == 0 || side == 4 { va.gz <= vb.gz } else { va.gx <= vb.gx };
					let wa = voxel_to_world(mesh.orig_wx, mesh.orig_wy, t.tx, t.ty, t.z_base, va.gx, va.gz, va.gy);
					let wb = voxel_to_world(mesh.orig_wx, mesh.orig_wy, t.tx, t.ty, t.z_base, vb.gx, vb.gz, vb.gy);

					for &(npi, blo, bhi, zb0, zb1, b_asc) in nlist {
						if let Some((t0, t1)) = border_edges_clip_slab(wa[2], wb[2], alo, ahi, zb0, zb1, blo, bhi, a_asc, b_asc) {
							if seen.insert((pi as u16, nti, npi)) {
								let pa = [wa[0] + (wb[0] - wa[0]) * t0, wa[1] + (wb[1] - wa[1]) * t0, wa[2] + (wb[2] - wa[2]) * t0];
								let pb = [wa[0] + (wb[0] - wa[0]) * t1, wa[1] + (wb[1] - wa[1]) * t1, wa[2] + (wb[2] - wa[2]) * t1];
								let mid = [0.5 * (pa[0] + pb[0]), 0.5 * (pa[1] + pb[1]), 0.5 * (pa[2] + pb[2])];
								let span_pos = if side == 0 || side == 4 { mid[0] } else { mid[1] };
								out.push(TileBorderLink { src_poly: pi as u16, dst_ti: nti, dst_poly: npi, side, pa, pb, mid, span_pos });
							}
						}
					}
				}
			}

			// Include rare border exceptions too.
			for ex in &border_ex[ti] {
				let Some((dtx, dty)) = side_delta(ex.side) else { continue };
				let Some(&nti) = mesh.by_key.get(&tile_key(t.tx + dtx, t.ty + dty)) else { continue };
				let sp = ex.src_poly - 1;
				let dp = ex.dst_poly - 1;
				if (sp as usize) < t.polys.len() && (dp as usize) < mesh.tiles[nti].polys.len() && seen.insert((sp, nti, dp)) {
					let mid = t.poly_centroid(mesh.orig_wx, mesh.orig_wy, sp as usize);
					let span_pos = if ex.side == 0 || ex.side == 4 { mid[0] } else { mid[1] };
					out.push(TileBorderLink { src_poly: sp, dst_ti: nti, dst_poly: dp, side: ex.side, pa: mid, pb: mid, mid, span_pos });
				}
			}

			out
		})
		.collect()
}

/// Raw candidate macro node before final 1-based global indexing.
#[derive(Clone, Debug)]
struct NodeSeed {
	chunk_key: u32,
	ti: usize,
	poly0: u16,
	flags: u8,
	zone_id: u16,
	pos: [f64; 3],
}

/// Directed inter-chunk or off-mesh raw edge between `(chunkA, tiA, polyA)` and `(chunkB, tiB, polyB)`.
#[derive(Clone, Copy, Debug)]
struct RawBridge {
	u_ti: usize,
	u_poly0: u16,
	v_ti: usize,
	v_poly0: u16,
	yards: f64,
	slot: usize,
	edge_flags: u8,
	extra_cost_half: u16,
	zone2: u16,
}

/// Build the complete Tier-2 De-Cliqued Sparse Region-Portal Macro Graph for one continent.
pub fn build_macro_graph(mesh: &WrngContinent, overlays: &ContinentOverlays, offmesh: &[OffMeshLink], border_ex: &[Vec<BorderException>]) -> Result<(MacroGraph, MacroStats), String> {
	if mesh.tiles.is_empty() {
		let empty = MacroGraph {
			n_landmarks: 0,
			n_styles: 4,
			macro_span: MACRO_SPAN as u8,
			nodes: Vec::new(),
			m_edges: Vec::new(),
			n_edges: 0,
			rev_off: vec![0],
			rev_edges: Vec::new(),
			cell_dir: Vec::new(),
			m_alt: Vec::new(),
		};
		return Ok((empty, MacroStats::default()));
	}

	let cuts = crate::cuts::for_map(mesh.map_id);
	let cross_links = compute_all_cross_tile_links(mesh, border_ex);

	// Group tiles by 10x10 ADT macro cell key and pre-index intra-cell off-mesh links.
	let mut chunk_tiles: BTreeMap<u32, Vec<usize>> = BTreeMap::new();
	for (ti, t) in mesh.tiles.iter().enumerate() {
		let ck = macro_cell_of_tile(t.tx, t.ty);
		chunk_tiles.entry(ck).or_default().push(ti);
	}
	let mut chunk_offmesh: FxHashMap<u32, Vec<&OffMeshLink>> = FxHashMap::default();
	for l in offmesh {
		let ck_a = macro_cell_of_tile(l.from_tx as i32, l.from_ty as i32);
		let ck_b = macro_cell_of_tile(l.to_tx as i32, l.to_ty as i32);
		if ck_a == ck_b {
			chunk_offmesh.entry(ck_a).or_default().push(l);
		}
	}

	// Compute intra-chunk bidirectional connected component IDs per polygon in parallel so every
	// distinct topological passage across a shared chunk border (gates, tunnels, bridges, caves,
	// mountain passes) gets a guaranteed macro portal and can NEVER be truncated by open plains!
	let chunk_keys_vec: Vec<u32> = chunk_tiles.keys().copied().collect();
	let comp_per_chunk: Vec<Vec<(usize, Vec<u16>)>> = chunk_keys_vec
		.par_iter()
		.map(|&ck| {
			let tlist = &chunk_tiles[&ck];
			let mut tile_base: FxHashMap<usize, u32> = FxHashMap::with_capacity_and_hasher(tlist.len(), Default::default());
			let mut total_p = 0u32;
			for &ti in tlist {
				tile_base.insert(ti, total_p);
				total_p += mesh.tiles[ti].polys.len() as u32;
			}
			let n = total_p as usize;
			let mut parent: Vec<u32> = (0..total_p).collect();
			let find = |par: &mut [u32], mut x: u32| -> u32 {
				while par[x as usize] != x {
					let p = par[x as usize];
					par[x as usize] = par[p as usize];
					x = p;
				}
				x
			};
			let union = |par: &mut [u32], a: u32, b: u32| {
				let ra = find(par, a);
				let rb = find(par, b);
				if ra != rb {
					if ra < rb {
						par[rb as usize] = ra;
					} else {
						par[ra as usize] = rb;
					}
				}
			};
			for &ti in tlist {
				let t = &mesh.tiles[ti];
				let base = tile_base[&ti];
				let mut half: FxHashMap<(u16, u16), u32> = FxHashMap::with_capacity_and_hasher(t.polys.len() * 4, Default::default());
				for (pi, p) in t.polys.iter().enumerate() {
					let nv = p.verts.len();
					for e in 0..nv {
						let va = p.verts[e];
						let vb = p.verts[(e + 1) % nv];
						let u = base + pi as u32;
						if let Some(&v) = half.get(&(vb, va)) {
							union(&mut parent, u, v);
						} else {
							half.insert((va, vb), u);
						}
					}
				}
				for bl in &cross_links[ti] {
					if let Some(&dbase) = tile_base.get(&bl.dst_ti) {
						union(&mut parent, base + bl.src_poly as u32, dbase + bl.dst_poly as u32);
					}
				}
			}
			if let Some(om_list) = chunk_offmesh.get(&ck) {
				for l in om_list {
					if !l.is_bidir() {
						continue;
					}
					if let (Some(&ti_a), Some(&ti_b)) = (mesh.by_key.get(&l.from_tile_key()), mesh.by_key.get(&l.to_tile_key())) {
						if let (Some(&ba), Some(&bb)) = (tile_base.get(&ti_a), tile_base.get(&ti_b)) {
							let u = ba + l.from_poly.saturating_sub(1) as u32;
							let v = bb + l.to_poly.saturating_sub(1) as u32;
							if (u as usize) < n && (v as usize) < n {
								union(&mut parent, u, v);
							}
						}
					}
				}
			}
			let mut root_to_id: FxHashMap<u32, u16> = FxHashMap::default();
			let mut next_cid = 0u16;
			let mut per_tile = Vec::with_capacity(tlist.len());
			for &ti in tlist {
				let base = tile_base[&ti] as usize;
				let np = mesh.tiles[ti].polys.len();
				let mut cids = vec![0u16; np];
				for pi in 0..np {
					let r = find(&mut parent, (base + pi) as u32);
					let cid = *root_to_id.entry(r).or_insert_with(|| {
						let id = next_cid;
						next_cid = next_cid.saturating_add(1);
						id
					});
					cids[pi] = cid;
				}
				per_tile.push((ti, cids));
			}
			per_tile
		})
		.collect();

	let mut poly_comp: Vec<Vec<u16>> = vec![Vec::new(); mesh.tiles.len()];
	let mut comp_poly_count: FxHashMap<(u32, u16), u32> = FxHashMap::default();
	let mut comp_tile_count: FxHashMap<(u32, u16), u16> = FxHashMap::default();
	for chunk_res in comp_per_chunk {
		for (ti, cids) in chunk_res {
			let ck = macro_cell_of_tile(mesh.tiles[ti].tx, mesh.tiles[ti].ty);
			let mut seen_cids: FxHashSet<u16> = FxHashSet::default();
			for &cid in &cids {
				*comp_poly_count.entry((ck, cid)).or_default() += 1;
				if seen_cids.insert(cid) {
					*comp_tile_count.entry((ck, cid)).or_default() += 1;
				}
			}
			poly_comp[ti] = cids;
		}
	}

	// Track which intra-cell components host promoted off-mesh links or connect to >= 2 neighbor cells.
	// A tiny border pocket (< 150 polys, <= 6 tiles) that only touches 1 neighbor cell and has no
	// promoted off-mesh link cannot lie on any transit path and creates a dead-end leaf + clique bloat.
	let mut comp_has_special: FxHashSet<(u32, u16)> = FxHashSet::default();
	for l in offmesh {
		let is_lift = l.move_type == move_type::LIFT;
		let is_stitch_or_climb = matches!(l.move_type, move_type::STITCH | move_type::CLIMB | move_type::DIVE);
		let is_verified_drop = (l.flags & crate::cost::offmesh_flags::EMPIRICAL_VERIFIED) != 0;
		if !is_lift && !is_stitch_or_climb && !is_verified_drop {
			continue;
		}
		if let Some(&ti_a) = mesh.by_key.get(&l.from_tile_key()) {
			let pa0 = l.from_poly.saturating_sub(1) as usize;
			if pa0 < poly_comp[ti_a].len() {
				comp_has_special.insert((macro_cell_of_tile(l.from_tx as i32, l.from_ty as i32), poly_comp[ti_a][pa0]));
			}
		}
		if let Some(&ti_b) = mesh.by_key.get(&l.to_tile_key()) {
			let pb0 = l.to_poly.saturating_sub(1) as usize;
			if pb0 < poly_comp[ti_b].len() {
				comp_has_special.insert((macro_cell_of_tile(l.to_tx as i32, l.to_ty as i32), poly_comp[ti_b][pb0]));
			}
		}
	}
	let mut comp_nbr_comps: FxHashMap<(u32, u16), FxHashSet<(u32, u16)>> = FxHashMap::default();
	for (ti, t) in mesh.tiles.iter().enumerate() {
		let ck_a = macro_cell_of_tile(t.tx, t.ty);
		for bl in &cross_links[ti] {
			let nt = &mesh.tiles[bl.dst_ti];
			let ck_b = macro_cell_of_tile(nt.tx, nt.ty);
			if ck_a != ck_b {
				let ca = poly_comp[ti][bl.src_poly as usize];
				let cb = poly_comp[bl.dst_ti][bl.dst_poly as usize];
				comp_nbr_comps.entry((ck_a, ca)).or_default().insert((ck_b, cb));
			}
		}
	}
	let is_tiny_dead_end = |ck: u32, cid: u16| -> bool {
		if comp_has_special.contains(&(ck, cid)) {
			return false;
		}
		let nbrs = comp_nbr_comps.get(&(ck, cid)).map_or(0, |s| s.len());
		if nbrs > 1 {
			return false;
		}
		let polys = comp_poly_count.get(&(ck, cid)).copied().unwrap_or(0);
		let tiles = comp_tile_count.get(&(ck, cid)).copied().unwrap_or(0);
		polys < 150 && tiles <= 6
	};

	// Step 1: Collect component-preserving cross-cell border portals on 10x10 ADT macro boundaries.
	// Group by (ck_a, ck_b, side, comp_a, comp_b, is_water) on sides 0 (+tx) and 2 (+ty) so every
	// distinct tunnel/gate/pass and land-vs-water crossing is preserved without fracturing open fields
	// into redundant road/hub sub-groups or emitting useless dead-end border pockets.
	let mut side_groups: BTreeMap<(u32, u32, u8, u16, u16, u8), Vec<(usize, u16, usize, u16, [f64; 3], f64, bool, u8)>> = BTreeMap::new();
	for (ti, t) in mesh.tiles.iter().enumerate() {
		let ck_a = macro_cell_of_tile(t.tx, t.ty);
		for bl in &cross_links[ti] {
			if bl.side != 0 && bl.side != 2 {
				continue;
			}
			let nt = &mesh.tiles[bl.dst_ti];
			let ck_b = macro_cell_of_tile(nt.tx, nt.ty);
			if ck_a == ck_b {
				continue;
			}
			let comp_a = poly_comp[ti][bl.src_poly as usize];
			let comp_b = poly_comp[bl.dst_ti][bl.dst_poly as usize];
			if is_tiny_dead_end(ck_a, comp_a) || is_tiny_dead_end(ck_b, comp_b) {
				continue;
			}
			let attr_a = t.polys[bl.src_poly as usize].attr;
			let bc = attr::base_class(attr_a);
			let is_w = if bc == attr::WATER { 1u8 } else { 0u8 };
			let is_road = bc == attr::ROAD;
			let hub_bits = attr_a & (attr::HUB_ALLIANCE | attr::HUB_HORDE);
			side_groups.entry((ck_a, ck_b, bl.side, comp_a, comp_b, is_w)).or_default().push((ti, bl.src_poly, bl.dst_ti, bl.dst_poly, bl.mid, bl.span_pos, is_road, hub_bits));
		}
	}

	// For each distinct (ck_a, ck_b, side, comp_a, comp_b, is_water), merge contiguous open-field border edges
	// into 1–2 portals (splitting only on gap > 60 yd, multi-floor jump > 10 yd, hub change, or span > 220 yd).
	let mut node_map: BTreeMap<(u32, usize, u16), usize> = BTreeMap::new();
	let mut node_seeds: Vec<NodeSeed> = Vec::new();
	let mut bridges: Vec<RawBridge> = Vec::new();

	let ensure_node = |node_map: &mut BTreeMap<(u32, usize, u16), usize>, node_seeds: &mut Vec<NodeSeed>, ti: usize, poly0: u16, flags: u8| -> usize {
		let t = &mesh.tiles[ti];
		let ck = macro_cell_of_tile(t.tx, t.ty);
		if let Some(&idx) = node_map.get(&(ck, ti, poly0)) {
			node_seeds[idx].flags |= flags;
			return idx;
		}
		let pos = t.poly_centroid(mesh.orig_wx, mesh.orig_wy, poly0 as usize);
		let zone_id = overlays.zone_at(pos[0], pos[1]);
		let mut nf = flags;
		if attr::base_class(t.polys[poly0 as usize].attr) == attr::WATER {
			nf |= macro_node_flags::IS_WATER;
		}
		let idx = node_seeds.len();
		node_seeds.push(NodeSeed { chunk_key: ck, ti, poly0, flags: nf, zone_id, pos });
		node_map.insert((ck, ti, poly0), idx);
		idx
	};

	for ((_ck_a, _ck_b, _side, _ca, _cb, _is_w), mut list) in side_groups {
		list.sort_by(|a, b| a.5.total_cmp(&b.5).then(a.4[2].total_cmp(&b.4[2])));
		let mut runs: Vec<Vec<usize>> = Vec::new();
		for i in 0..list.len() {
			let cur = &list[i];
			let start_new = if let Some(last_run) = runs.last() {
				let prev = &list[*last_run.last().unwrap()];
				(cur.5 - prev.5).abs() > 60.0 || (cur.4[2] - prev.4[2]).abs() > 10.0 || cur.7 != prev.7
			} else {
				true
			};
			if start_new {
				runs.push(vec![i]);
			} else {
				runs.last_mut().unwrap().push(i);
			}
		}
		if runs.len() > 2 {
			// Prefer any run containing a ROAD polygon, then non-hub open runs, then largest runs.
			runs.sort_by(|a, b| {
				let ra = a.iter().any(|&i| list[i].6);
				let rb = b.iter().any(|&i| list[i].6);
				let ha = list[a[0]].7 == 0;
				let hb = list[b[0]].7 == 0;
				rb.cmp(&ra).then(hb.cmp(&ha)).then(b.len().cmp(&a.len()))
			});
			runs.truncate(2);
		}
		let mut picks = Vec::new();
		if runs.len() == 1 {
			let run = &runs[0];
			let span = (list[*run.last().unwrap()].5 - list[run[0]].5).abs();
			let road_idxs: Vec<usize> = run.iter().copied().filter(|&i| list[i].6).collect();
			if span > 260.0 && run.len() >= 2 {
				let i1 = run[run.len() / 4];
				let i2 = run[(run.len() * 3) / 4];
				if !road_idxs.is_empty() {
					let rm = road_idxs[road_idxs.len() / 2];
					if (list[rm].5 - list[i1].5).abs() <= (list[rm].5 - list[i2].5).abs() {
						picks.push(list[rm]);
						if (list[i2].5 - list[rm].5).abs() > 100.0 {
							picks.push(list[i2]);
						}
					} else {
						if (list[rm].5 - list[i1].5).abs() > 100.0 {
							picks.push(list[i1]);
						}
						picks.push(list[rm]);
					}
				} else {
					picks.push(list[i1]);
					picks.push(list[i2]);
				}
			} else if !road_idxs.is_empty() {
				picks.push(list[road_idxs[road_idxs.len() / 2]]);
			} else {
				picks.push(list[run[run.len() / 2]]);
			}
		} else {
			for run in runs {
				let road_idxs: Vec<usize> = run.iter().copied().filter(|&i| list[i].6).collect();
				if !road_idxs.is_empty() {
					picks.push(list[road_idxs[road_idxs.len() / 2]]);
				} else {
					picks.push(list[run[run.len() / 2]]);
				}
			}
		}
		picks.truncate(2);
		for pick in picks {
			let (ti_a, pa0, ti_b, pb0, _, _, _, _) = pick;
			let na = ensure_node(&mut node_map, &mut node_seeds, ti_a, pa0, macro_node_flags::IS_PORTAL);
			let nb = ensure_node(&mut node_map, &mut node_seeds, ti_b, pb0, macro_node_flags::IS_PORTAL);
			let pa_pos = node_seeds[na].pos;
			let pb_pos = node_seeds[nb].pos;
			let d3 = ((pb_pos[0] - pa_pos[0]).powi(2) + (pb_pos[1] - pa_pos[1]).powi(2) + (pb_pos[2] - pa_pos[2]).powi(2)).sqrt().max(0.5);
			let (slot_a, ef_a) = poly_macro_slot(mesh.tiles[ti_a].polys[pa0 as usize].attr);
			let (slot_b, ef_b) = poly_macro_slot(mesh.tiles[ti_b].polys[pb0 as usize].attr);
			let za = node_seeds[na].zone_id;
			let zb = node_seeds[nb].zone_id;
			let slide = mesh.tiles[ti_a].polys[pa0 as usize].area == wrng_area::RUTSCH || mesh.tiles[ti_b].polys[pb0 as usize].area == wrng_area::RUTSCH;
			let veto = slide_flag(&mesh.tiles[ti_a], pa0 as usize) | slide_flag(&mesh.tiles[ti_b], pb0 as usize);
			if !slide || crate::cost::slide_step(pb_pos[2] - pa_pos[2]) {
				bridges.push(RawBridge {
					u_ti: ti_a,
					u_poly0: pa0,
					v_ti: ti_b,
					v_poly0: pb0,
					yards: d3,
					slot: slot_a,
					edge_flags: ef_a | veto,
					extra_cost_half: 0,
					zone2: if zb == za { 0 } else { zb },
				});
			}
			if !slide || crate::cost::slide_step(pa_pos[2] - pb_pos[2]) {
				bridges.push(RawBridge {
					u_ti: ti_b,
					u_poly0: pb0,
					v_ti: ti_a,
					v_poly0: pa0,
					yards: d3,
					slot: slot_b,
					edge_flags: ef_b | veto,
					extra_cost_half: 0,
					zone2: if za == zb { 0 } else { za },
				});
			}
		}
	}

	// Step 2: Promote lifts, curated/telemetry stitches/climbs/dives, and empirically verified drops into macro nodes.
	// Synthesized cliff drops stay inside intra-chunk Dijkstra and Tier-1 local A* so they don't bloat macro cliques.
	for l in offmesh {
		let Some(&ti_a) = mesh.by_key.get(&l.from_tile_key()) else { continue };
		let Some(&ti_b) = mesh.by_key.get(&l.to_tile_key()) else { continue };
		let pa0 = l.from_poly.saturating_sub(1);
		let pb0 = l.to_poly.saturating_sub(1);
		if (pa0 as usize) >= mesh.tiles[ti_a].polys.len() || (pb0 as usize) >= mesh.tiles[ti_b].polys.len() {
			continue;
		}
		let is_lift = l.move_type == move_type::LIFT;
		let is_stitch_or_climb = matches!(l.move_type, move_type::STITCH | move_type::CLIMB | move_type::DIVE);
		let is_verified_drop = (l.flags & crate::cost::offmesh_flags::EMPIRICAL_VERIFIED) != 0;
		if !is_lift && !is_stitch_or_climb && !is_verified_drop {
			continue;
		}
		let nf = if is_lift { macro_node_flags::IS_LIFT } else { macro_node_flags::IS_PORTAL };
		let na = ensure_node(&mut node_map, &mut node_seeds, ti_a, pa0, nf);
		let nb = ensure_node(&mut node_map, &mut node_seeds, ti_b, pb0, nf);
		let mut ef = 0u8;
		if is_lift {
			ef |= macro_edge_flags::IS_LIFT;
		} else if matches!(l.move_type, move_type::DROP | move_type::DROP_WATER) {
			ef |= macro_edge_flags::IS_DROP;
		} else if l.move_type == move_type::DROP_CROWD {
			ef |= macro_edge_flags::IS_CROWD_DROP;
		}
		if l.move_type == move_type::DIVE {
			ef |= macro_edge_flags::HAS_WATER;
		}
		let slot = if l.move_type == move_type::DIVE { 5 } else { 0 };
		let d3 = l.dist_3d().max(0.5);
		let za = node_seeds[na].zone_id;
		let zb = node_seeds[nb].zone_id;
		bridges.push(RawBridge { u_ti: ti_a, u_poly0: pa0, v_ti: ti_b, v_poly0: pb0, yards: d3, slot, edge_flags: ef, extra_cost_half: l.extra_cost_half_yd, zone2: if zb == za { 0 } else { zb } });
		if l.is_bidir() {
			bridges.push(RawBridge {
				u_ti: ti_b,
				u_poly0: pb0,
				v_ti: ti_a,
				v_poly0: pa0,
				yards: d3,
				slot,
				edge_flags: ef,
				extra_cost_half: l.extra_cost_half_yd,
				zone2: if za == zb { 0 } else { za },
			});
		}
	}

	// Assign final 1-based global macro node IDs sorted strictly by (chunkKey, tx, ty, poly0).
	node_seeds.sort_by(|a, b| a.chunk_key.cmp(&b.chunk_key).then(mesh.tiles[a.ti].tx.cmp(&mesh.tiles[b.ti].tx)).then(mesh.tiles[a.ti].ty.cmp(&mesh.tiles[b.ti].ty)).then(a.poly0.cmp(&b.poly0)));
	if node_seeds.len() > 65535 {
		return Err(format!("macro: node count {} exceeds u16 max (65535)", node_seeds.len()));
	}
	let n_nodes = node_seeds.len();
	let mut key_to_node1: FxHashMap<(usize, u16), u16> = FxHashMap::with_capacity_and_hasher(n_nodes, Default::default());
	let mut cell_dir: Vec<MacroCellDir> = Vec::new();
	let mut chunk_node_ranges: BTreeMap<u32, (usize, usize)> = BTreeMap::new();

	for (i, ns) in node_seeds.iter().enumerate() {
		key_to_node1.insert((ns.ti, ns.poly0), (i + 1) as u16);
		if let Some(last) = cell_dir.last_mut().filter(|c| c.chunk_key == ns.chunk_key) {
			last.count += 1;
		} else {
			cell_dir.push(MacroCellDir { chunk_key: ns.chunk_key, first_node: (i + 1) as u16, count: 1 });
		}
	}
	for c in &cell_dir {
		let s = c.first_node as usize - 1;
		chunk_node_ranges.insert(c.chunk_key, (s, s + c.count as usize));
	}

	// Step 3: Parallel Rayon 6-extremum Pareto intra-chunk Dijkstra with exact entry-point string-pull!
	let chunk_list: Vec<(u32, usize, usize)> = chunk_node_ranges.iter().filter(|(_, (s, e))| e - s >= 2).map(|(&ck, &(s, e))| (ck, s, e)).collect();

	// Identical line-projected portal entry formula to router.rs / LocalAStar.lua (eliminates centroid zig-zag!).
	let project_entry = |eu: [f64; 3], a: [f64; 3], b: [f64; 3], goal: [f64; 3]| -> [f64; 3] {
		let dx = b[0] - a[0];
		let dy = b[1] - a[1];
		let l2 = dx * dx + dy * dy;
		if l2 <= 1e-10 {
			return [0.5 * (a[0] + b[0]), 0.5 * (a[1] + b[1]), 0.5 * (a[2] + b[2])];
		}
		let su = dx * (eu[1] - a[1]) - dy * (eu[0] - a[0]);
		let sg = dx * (goal[1] - a[1]) - dy * (goal[0] - a[0]);
		let (gx, gy) = if su * sg > 0.0 {
			let k = 2.0 * sg / l2;
			(goal[0] + dy * k, goal[1] - dx * k)
		} else {
			(goal[0], goal[1])
		};
		let rx = gx - eu[0];
		let ry = gy - eu[1];
		let denom = dx * ry - dy * rx;
		let t = if denom.abs() > 1e-6 { ((eu[0] - a[0]) * ry - (eu[1] - a[1]) * rx) / denom } else { ((eu[0] - a[0]) * dx + (eu[1] - a[1]) * dy) / l2 }.clamp(0.0, 1.0);
		[a[0] + dx * t, a[1] + dy * t, a[2] + (b[2] - a[2]) * t]
	};

	let intra_edges_per_chunk: Vec<Vec<(u16, MacroEdge)>> = chunk_list
		.par_iter()
		.map(|&(ck, n_start, n_end)| {
			let Some(tiles_in_chunk) = chunk_tiles.get(&ck) else { return Vec::new() };
			// Assign local contiguous polygon IDs inside this 5x5 chunk.
			let mut tile_base: FxHashMap<usize, u32> = FxHashMap::with_capacity_and_hasher(tiles_in_chunk.len(), Default::default());
			let mut total_p = 0u32;
			for &ti in tiles_in_chunk {
				tile_base.insert(ti, total_p);
				total_p += mesh.tiles[ti].polys.len() as u32;
			}
			let total_p = total_p as usize;
			if total_p == 0 {
				return Vec::new();
			}

			// Per local poly: centroid, attr, area, zoneId.
			let mut p_pos = vec![[0.0f64; 3]; total_p];
			let mut p_attr = vec![0u8; total_p];
			let mut slide_flags = vec![0u8; total_p];
			let mut p_area = vec![0u8; total_p];
			let mut p_zone = vec![0u16; total_p];
			for &ti in tiles_in_chunk {
				let t = &mesh.tiles[ti];
				let base = tile_base[&ti] as usize;
				for (pi, p) in t.polys.iter().enumerate() {
					let c = t.poly_centroid(mesh.orig_wx, mesh.orig_wy, pi);
					p_pos[base + pi] = c;
					p_attr[base + pi] = p.attr;
					p_area[base + pi] = p.area;
					slide_flags[base + pi] = slide_flag(t, pi);
					p_zone[base + pi] = overlays.zone_at(c[0], c[1]);
				}
			}

			// Directed local adjacency with shared portal vertices [pa, pb] for exact entry-point string-pull!
			#[derive(Clone, Copy)]
			struct LocalStep {
				dst: u32,
				dist: f64,
				dz: f64,
				mt: u8, // 0 = walk
				extra: f64,
				pa: [f64; 3],
				pb: [f64; 3],
			}
			let mut adj: Vec<Vec<LocalStep>> = vec![Vec::new(); total_p];

			// Internal shared half-edges + intra-chunk cross-tile links.
			for &ti in tiles_in_chunk {
				let t = &mesh.tiles[ti];
				let base = tile_base[&ti];
				let mut half: FxHashMap<(u16, u16), u32> = FxHashMap::with_capacity_and_hasher(t.polys.len() * 4, Default::default());
				for (pi, p) in t.polys.iter().enumerate() {
					let n = p.verts.len();
					for e in 0..n {
						half.entry((p.verts[e], p.verts[(e + 1) % n])).or_insert(base + pi as u32);
					}
				}
				for (pi, p) in t.polys.iter().enumerate() {
					let u = (base + pi as u32) as usize;
					let n = p.verts.len();
					for e in 0..n {
						let va = p.verts[e];
						let vb = p.verts[(e + 1) % n];
						if let Some(&v) = half.get(&(vb, va)) {
							if v as usize != u {
								let wa = t.vert_world(mesh.orig_wx, mesh.orig_wy, va);
								let wb = t.vert_world(mesh.orig_wx, mesh.orig_wy, vb);
								let d = ((p_pos[v as usize][0] - p_pos[u][0]).powi(2) + (p_pos[v as usize][1] - p_pos[u][1]).powi(2) + (p_pos[v as usize][2] - p_pos[u][2]).powi(2)).sqrt().max(0.1);
								adj[u].push(LocalStep { dst: v, dist: d, dz: p_pos[v as usize][2] - p_pos[u][2], mt: 0, extra: 0.0, pa: wa, pb: wb });
							}
						}
					}
				}
				for bl in &cross_links[ti] {
					if let Some(&dbase) = tile_base.get(&bl.dst_ti) {
						let u = (base + bl.src_poly as u32) as usize;
						let v = dbase + bl.dst_poly as u32;
						let d = ((p_pos[v as usize][0] - p_pos[u][0]).powi(2) + (p_pos[v as usize][1] - p_pos[u][1]).powi(2) + (p_pos[v as usize][2] - p_pos[u][2]).powi(2)).sqrt().max(0.1);
						adj[u].push(LocalStep { dst: v, dist: d, dz: p_pos[v as usize][2] - p_pos[u][2], mt: 0, extra: 0.0, pa: bl.pa, pb: bl.pb });
					}
				}
			}

			// Intra-chunk off-mesh links.
			if let Some(om_list) = chunk_offmesh.get(&ck) {
				for l in om_list {
					let (Some(&ti_a), Some(&ti_b)) = (mesh.by_key.get(&l.from_tile_key()), mesh.by_key.get(&l.to_tile_key())) else {
						continue;
					};
					let (Some(&ba), Some(&bb)) = (tile_base.get(&ti_a), tile_base.get(&ti_b)) else { continue };
					let u = ba + l.from_poly.saturating_sub(1) as u32;
					let v = bb + l.to_poly.saturating_sub(1) as u32;
					if (u as usize) >= total_p || (v as usize) >= total_p {
						continue;
					}
					let d = l.dist_3d().max(0.1);
					let extra = l.extra_cost_yards();
					let sp = [l.sx as f64, l.sy as f64, l.sz as f64];
					let ep = [l.ex as f64, l.ey as f64, l.ez as f64];
					adj[u as usize].push(LocalStep { dst: v, dist: d, dz: (l.ez - l.sz) as f64, mt: l.move_type, extra, pa: sp, pb: ep });
					if l.is_bidir() {
						adj[v as usize].push(LocalStep { dst: u, dist: d, dz: (l.sz - l.ez) as f64, mt: l.move_type, extra, pa: ep, pb: sp });
					}
				}
			}

			for (u, edges) in adj.iter_mut().enumerate() {
				edges.retain(|e| {
					let v = e.dst as usize;
					let slide = p_area[u] == wrng_area::RUTSCH || p_area[v] == wrng_area::RUTSCH;
					(!slide || crate::cost::slide_step(p_pos[v][2] - p_pos[u][2])) && !crate::cuts::blocked(&cuts, p_pos[u], p_pos[v])
				});
			}
			// Local portal targets inside this chunk.
			let chunk_nodes: Vec<(u16, u32)> = (n_start..n_end)
				.filter_map(|ni| {
					let ns = &node_seeds[ni];
					let base = *tile_base.get(&ns.ti)?;
					Some(((ni + 1) as u16, base + ns.poly0 as u32))
				})
				.collect();
			if chunk_nodes.len() < 2 {
				return Vec::new();
			}

			let mut out_edges: Vec<(u16, MacroEdge)> = Vec::new();
			let mut dist_arr = vec![f64::INFINITY; total_p];
			let mut prev_node = vec![u32::MAX; total_p];
			let mut prev_step_idx = vec![0u16; total_p];
			let mut heap: BinaryHeap<HeapItem> = BinaryHeap::new();
			let mut path_steps: Vec<(u32, u16, u32)> = Vec::new();

			let has_steep_slide = slide_flags.contains(&macro_edge_flags::STEEP_SLIDE);
			// For each source portal in this chunk, run 6 extremal Dijkstras and keep Pareto-undominated edges!
			for &(u_id, u_local) in &chunk_nodes {
				let mut per_target: FxHashMap<u16, Vec<MacroEdge>> = FxHashMap::default();
				let u_zone = node_seeds[u_id as usize - 1].zone_id;

				// Keep a balanced walking alternative when the other searches
				// would all price a fall through this cell.
				let walking = (has_steep_slide || chunk_offmesh.get(&ck).is_some_and(|ls| ls.iter().any(|l| matches!(l.move_type, move_type::DROP | move_type::DROP_WATER | move_type::DROP_CROWD))))
					.then_some(&PARETO_EXTREMES[5]);
				for (ext_i, weights) in PARETO_EXTREMES.iter().chain(walking).enumerate() {
					let allow_crowd = ext_i == 0 || ext_i == 1 || ext_i == 5;
					dist_arr.fill(f64::INFINITY);
					prev_node.fill(u32::MAX);
					heap.clear();
					dist_arr[u_local as usize] = 0.0;
					heap.push(HeapItem { cost: 0.0, node: u_local });

					while let Some(HeapItem { cost, node }) = heap.pop() {
						let ui = node as usize;
						if cost > dist_arr[ui] + 1e-9 {
							continue;
						}
						for (si, st) in adj[ui].iter().enumerate() {
							if ext_i == PARETO_EXTREMES.len()
								&& (slide_flags[ui] != 0 || slide_flags[st.dst as usize] != 0 || matches!(st.mt, move_type::DROP | move_type::DROP_WATER | move_type::DROP_CROWD))
							{
								continue;
							}
							if st.mt == move_type::DROP_CROWD && !allow_crowd {
								continue;
							}
							let vi = st.dst as usize;
							let step_cost = if st.mt == 0 {
								let (slot, _) = poly_macro_slot(p_attr[ui]);
								let mut m = weights[slot];
								if p_area[ui] == wrng_area::RUTSCH && slot == 3 {
									let style = match ext_i {
										0 | 1 => 0,
										2 => 2,
										_ => 1,
									};
									m = crate::cost::RUTSCH_DOWN_MULT[style];
								}
								if p_area[ui] == wrng_area::HANG && st.dz > 0.0 {
									let dxy = (st.dist * st.dist - st.dz * st.dz).max(0.0).sqrt();
									if st.dz > HANG_UPHILL_TAN * dxy {
										m *= HANG_UPHILL_MULT;
									}
								}
								st.dist * m
							} else if st.mt == move_type::LIFT {
								if st.extra > 0.0 {
									st.extra
								} else {
									105.0 + st.dz.abs() * 1.4
								}
							} else if st.mt == move_type::DIVE {
								st.dist * weights[5] + st.extra
							} else {
								st.dist * weights[0] + st.extra
							};
							let ng = cost + step_cost;
							if ng + 1e-9 < dist_arr[vi] {
								dist_arr[vi] = ng;
								prev_node[vi] = node;
								prev_step_idx[vi] = si as u16;
								heap.push(HeapItem { cost: ng, node: st.dst });
							}
						}
					}

					// Reconstruct path breakdown to every reached peer portal v_id using exact entry-point projection!
					for &(v_id, v_local) in &chunk_nodes {
						if v_id == u_id || !dist_arr[v_local as usize].is_finite() {
							continue;
						}
						path_steps.clear();
						let mut cur = v_local;
						let mut hops = 0usize;
						while cur != u_local && prev_node[cur as usize] != u32::MAX && hops < total_p {
							let par = prev_node[cur as usize];
							path_steps.push((par, prev_step_idx[cur as usize], cur));
							cur = par;
							hops += 1;
						}
						if cur != u_local {
							continue;
						}
						path_steps.reverse();

						let mut slot_yd = [0.0f64; 8];
						let mut total_yd = 0.0f64;
						let mut extra_yd = 0.0f64;
						let mut eflags = slide_flags[u_local as usize];
						let mut zone_yd: FxHashMap<u16, f64> = FxHashMap::default();
						let mut cur_pt = p_pos[u_local as usize];
						let v_pos = p_pos[v_local as usize];

						for &(par, sidx, dst_local) in &path_steps {
							let st = adj[par as usize][sidx as usize];
							let ui = par as usize;
							eflags |= slide_flags[dst_local as usize];
							if st.mt == 0 {
								let next_pt = project_entry(cur_pt, st.pa, st.pb, v_pos);
								let seg = ((next_pt[0] - cur_pt[0]).powi(2) + (next_pt[1] - cur_pt[1]).powi(2) + (next_pt[2] - cur_pt[2]).powi(2)).sqrt();
								let (slot, sf) = poly_macro_slot(p_attr[ui]);
								eflags |= sf;
								slot_yd[slot] += seg;
								total_yd += seg;
								let z = p_zone[ui];
								if z != 0 {
									*zone_yd.entry(z).or_default() += seg;
								}
								cur_pt = next_pt;
							} else {
								let app = ((st.pa[0] - cur_pt[0]).powi(2) + (st.pa[1] - cur_pt[1]).powi(2) + (st.pa[2] - cur_pt[2]).powi(2)).sqrt();
								let (uslot, usf) = poly_macro_slot(p_attr[ui]);
								eflags |= usf;
								slot_yd[uslot] += app;
								total_yd += app;
								if st.mt == move_type::LIFT {
									eflags |= macro_edge_flags::IS_LIFT;
									extra_yd += if st.extra > 0.0 { st.extra } else { 105.0 + st.dz.abs() * 1.4 };
									total_yd += st.dist;
								} else {
									if matches!(st.mt, move_type::DROP | move_type::DROP_WATER) {
										eflags |= macro_edge_flags::IS_DROP;
									} else if st.mt == move_type::DROP_CROWD {
										eflags |= macro_edge_flags::IS_CROWD_DROP;
									}
									let slot = if st.mt == move_type::DIVE {
										eflags |= macro_edge_flags::HAS_WATER;
										5
									} else {
										0
									};
									slot_yd[slot] += st.dist;
									extra_yd += st.extra;
									total_yd += st.dist;
								}
								let z = p_zone[dst_local as usize];
								if z != 0 {
									*zone_yd.entry(z).or_default() += app + st.dist;
								}
								cur_pt = st.pb;
							}
						}
						// Final tail inside destination portal polygon v_local.
						let tail = ((v_pos[0] - cur_pt[0]).powi(2) + (v_pos[1] - cur_pt[1]).powi(2) + (v_pos[2] - cur_pt[2]).powi(2)).sqrt();
						let (vslot, vsf) = poly_macro_slot(p_attr[v_local as usize]);
						eflags |= vsf;
						slot_yd[vslot] += tail;
						total_yd += tail;
						let zv = p_zone[v_local as usize];
						if zv != 0 {
							*zone_yd.entry(zv).or_default() += tail;
						}

						// Build zone1 / zone2 mix relative to zone(u).
						let z1_yd = zone_yd.get(&u_zone).copied().unwrap_or(0.0);
						let second_zone = zone_yd.iter().filter(|&(&z, _)| z != u_zone && z != 0).max_by(|a, b| a.1.total_cmp(b.1).then_with(|| b.0.cmp(a.0))).map(|(&z, &y)| (z, y));
						let (zone2, zone1_frac) = match second_zone {
							Some((z2, y2)) if y2 > 0.05 * total_yd => {
								let denom = (z1_yd + y2).max(1e-6);
								let f1 = (z1_yd / denom * 255.0).round().clamp(0.0, 255.0) as u8;
								(z2, f1)
							}
							_ => (0, 255),
						};

						let mut class_mask = 0u8;
						let mut dist_half = [0u16; 8];
						let mut sum_half = 0u32;
						for c in 0..8 {
							let h = (slot_yd[c] * 2.0).round().clamp(0.0, 65535.0) as u16;
							if h > 0 {
								class_mask |= 1u8 << c;
								dist_half[c] = h;
								sum_half += h as u32;
							}
						}
						if class_mask == 0 {
							class_mask = 1;
							dist_half[0] = 1;
							sum_half = 1;
						}
						let cand = MacroEdge {
							dst_node: v_id,
							yards_half: sum_half.min(65535) as u16,
							zone2,
							zone1_frac,
							edge_flags: eflags,
							class_mask,
							dist_half,
							extra_cost_half: (extra_yd * 2.0).round().clamp(0.0, 65535.0) as u16,
						};

						// Do not discard a walk in favour of a fall within the usual 7% margin.
						// Otherwise removing a blocked fall can make an unrelated detour
						// cheaper simply by uncovering the walking route it displaced.
						let drops = macro_edge_flags::IS_DROP | macro_edge_flags::IS_CROWD_DROP;
						let list = per_target.entry(v_id).or_default();
						let dominated = list.iter().any(|old| {
							if old.edge_flags & macro_edge_flags::STEEP_SLIDE != cand.edge_flags & macro_edge_flags::STEEP_SLIDE || (old.edge_flags & drops != 0 && cand.edge_flags & drops == 0) {
								return false;
							}
							PARETO_EXTREMES.iter().all(|w| {
								let c_new = cand.price(w, 1.0, 1.0);
								let c_old = old.price(w, 1.0, 1.0);
								c_new >= c_old * 0.93
							})
						});
						if !dominated {
							// Remove any older edge strictly dominated by `cand`.
							list.retain(|old| {
								if old.edge_flags & macro_edge_flags::STEEP_SLIDE != cand.edge_flags & macro_edge_flags::STEEP_SLIDE || (cand.edge_flags & drops != 0 && old.edge_flags & drops == 0) {
									return true;
								}
								!PARETO_EXTREMES.iter().all(|w| {
									let c_new = cand.price(w, 1.0, 1.0);
									let c_old = old.price(w, 1.0, 1.0);
									c_old >= c_new * 0.93
								})
							});
							list.push(cand);
						}
					}
				}

				let mut targets: Vec<u16> = per_target.keys().copied().collect();
				targets.sort_unstable();
				for v_id in targets {
					for e in per_target.remove(&v_id).unwrap() {
						out_edges.push((u_id, e));
					}
				}
			}

			// De-cliquing: DAG-safe 2-hop transitive reduction inside this 10x10 macro cell.
			// Prunes long chord edges (u -> v) when strictly shorter kept hops (u -> w -> v) match
			// within 3% across all 6 Pareto weight extremes without introducing lifts, drops, new hubs,
			// or cross-zone mixes. Strictly preserves connectivity & 100% of lifts/drops.
			if out_edges.len() > 8 {
				let n_e = out_edges.len();
				let mut kept = vec![true; n_e];
				let mut e_prices: Vec<[f64; 6]> = Vec::with_capacity(n_e);
				let mut by_u: FxHashMap<u16, Vec<usize>> = FxHashMap::default();
				let mut by_uv: FxHashMap<(u16, u16), Vec<usize>> = FxHashMap::default();
				for (idx, &(u_id, ref e)) in out_edges.iter().enumerate() {
					let mut pr = [0.0f64; 6];
					for (wi, w) in PARETO_EXTREMES.iter().enumerate() {
						pr[wi] = e.price(w, 1.0, 1.0);
					}
					e_prices.push(pr);
					by_u.entry(u_id).or_default().push(idx);
					by_uv.entry((u_id, e.dst_node)).or_default().push(idx);
				}
				let mut order: Vec<usize> = (0..n_e).collect();
				order.sort_by(|&a, &b| out_edges[b].1.yards_half.cmp(&out_edges[a].1.yards_half).then(a.cmp(&b)));

				let forbid_mask = macro_edge_flags::SPECIAL_MASK | macro_edge_flags::STEEP_SLIDE | macro_edge_flags::ALLY_HUB | macro_edge_flags::HORDE_HUB;
				for idx in order {
					let (u_id, ref e) = out_edges[idx];
					if (e.edge_flags & macro_edge_flags::SPECIAL_MASK) != 0 || e.zone2 != 0 {
						continue;
					}
					let v_id = e.dst_node;
					let u_zone = node_seeds[u_id as usize - 1].zone_id;
					let Some(u_out) = by_u.get(&u_id) else { continue };
					let pe = &e_prices[idx];
					let mut can_prune = false;
					'outer: for &i1 in u_out {
						if !kept[i1] || i1 == idx {
							continue;
						}
						let e1 = &out_edges[i1].1;
						let w_id = e1.dst_node;
						if w_id == v_id || e1.yards_half >= e.yards_half || e1.zone2 != 0 {
							continue;
						}
						if node_seeds[w_id as usize - 1].zone_id != u_zone {
							continue;
						}
						if ((e1.edge_flags & forbid_mask) & !e.edge_flags) != 0 {
							continue;
						}
						let Some(wv_list) = by_uv.get(&(w_id, v_id)) else { continue };
						let p1 = &e_prices[i1];
						for &i2 in wv_list {
							if !kept[i2] {
								continue;
							}
							let e2 = &out_edges[i2].1;
							if e2.yards_half >= e.yards_half || e2.zone2 != 0 {
								continue;
							}
							if ((e2.edge_flags & forbid_mask) & !e.edge_flags) != 0 {
								continue;
							}
							let p2 = &e_prices[i2];
							if (0..6).all(|wi| p1[wi] + p2[wi] <= pe[wi] * 1.03) {
								can_prune = true;
								break 'outer;
							}
						}
					}
					if can_prune {
						kept[idx] = false;
					}
				}
				let mut filtered = Vec::with_capacity(n_e);
				for (idx, item) in out_edges.into_iter().enumerate() {
					if kept[idx] {
						filtered.push(item);
					}
				}
				out_edges = filtered;
			}

			out_edges
		})
		.collect();

	// Step 4: Assemble per-node outgoing Pareto edges (intra-chunk + inter-chunk bridges).
	let mut adj_edges: Vec<Vec<MacroEdge>> = vec![Vec::new(); n_nodes];
	for chunk_es in intra_edges_per_chunk {
		for (u1, e) in chunk_es {
			adj_edges[u1 as usize - 1].push(e);
		}
	}
	for b in bridges {
		let (Some(&u1), Some(&v1)) = (key_to_node1.get(&(b.u_ti, b.u_poly0)), key_to_node1.get(&(b.v_ti, b.v_poly0))) else {
			continue;
		};
		if u1 == v1 {
			continue;
		}
		let centre = |ti: usize, pi: u16| mesh.tiles[ti].poly_centroid(mesh.orig_wx, mesh.orig_wy, pi as usize);
		if crate::cuts::blocked(&cuts, centre(b.u_ti, b.u_poly0), centre(b.v_ti, b.v_poly0)) {
			continue;
		}
		let yh = (b.yards * 2.0).round().clamp(1.0, 65535.0) as u16;
		let is_lift = (b.edge_flags & macro_edge_flags::IS_LIFT) != 0;
		let mut dist_half = [0u16; 8];
		let class_mask = if is_lift {
			0u8
		} else {
			dist_half[b.slot] = yh;
			1u8 << b.slot
		};
		let e = MacroEdge {
			dst_node: v1,
			yards_half: yh,
			zone2: b.zone2,
			zone1_frac: if b.zone2 == 0 { 255 } else { 128 },
			edge_flags: b.edge_flags,
			class_mask,
			dist_half,
			extra_cost_half: b.extra_cost_half,
		};
		adj_edges[u1 as usize - 1].push(e);
	}

	// Sort each node's edges deterministically and enforce u8 outDeg <= 255.
	for list in &mut adj_edges {
		list.sort_by(|a, b| a.dst_node.cmp(&b.dst_node).then(a.yards_half.cmp(&b.yards_half)).then(a.class_mask.cmp(&b.class_mask)));
		list.dedup();
		if list.len() > 255 {
			list.sort_by_key(|e| (e.yards_half, e.dst_node));
			list.truncate(255);
			list.sort_by_key(|e| e.dst_node);
		}
	}

	// Step 5: Serialize mEdges and build mNodes + mRevOff + mRevEdges.
	let mut m_edges: Vec<u8> = Vec::new();
	let mut nodes: Vec<MacroNode> = Vec::with_capacity(n_nodes);
	let mut rev_buckets: Vec<Vec<(u16, u32)>> = vec![Vec::new(); n_nodes];
	let mut n_edges: u32 = 0;

	for (i, ns) in node_seeds.iter().enumerate() {
		let u1 = (i + 1) as u16;
		let t = &mesh.tiles[ns.ti];
		let edge_byte_off = (m_edges.len() + 1) as u32; // 1-based!
		let list = &adj_edges[i];
		for e in list {
			let cur_off1 = (m_edges.len() + 1) as u32;
			push_macro_edge(&mut m_edges, e);
			rev_buckets[e.dst_node as usize - 1].push((u1, cur_off1));
			n_edges += 1;
		}
		let qx = ((ns.pos[0] - mesh.orig_wx) * 2.0).round().clamp(0.0, 65535.0) as u16;
		let qy = ((ns.pos[1] - mesh.orig_wy) * 2.0).round().clamp(0.0, 65535.0) as u16;
		let qz = (ns.pos[2] * 4.0).round().clamp(-32768.0, 32767.0) as i16;
		nodes.push(MacroNode { edge_byte_off, out_deg: list.len() as u8, node_flags: ns.flags, zone_id: ns.zone_id, tx: t.tx as i16, ty: t.ty as i16, poly: ns.poly0 + 1, qx, qy, qz });
	}

	let mut rev_off = Vec::with_capacity(n_nodes + 1);
	let mut rev_edges = Vec::with_capacity(n_edges as usize);
	rev_off.push(0u32);
	for mut bucket in rev_buckets {
		bucket.sort_by_key(|&(src, off)| (src, off));
		rev_edges.extend(bucket);
		rev_off.push(rev_edges.len() as u32);
	}

	// Step 6: Select up to 12 landmarks via Farthest-Point Sampling + compute 4-style Directed ALT in parallel!
	let n_landmarks = MAX_LANDMARKS.min(n_nodes);
	let landmarks = select_landmarks_fps(n_nodes, &adj_edges, n_landmarks);

	// Pre-extract integer edge adjacency per style (forward + backward) for fast parallel Dijkstra.
	let style_alt_tables: Vec<Vec<u8>> = (0..ALL_STYLES.len())
		.into_par_iter()
		.map(|s_idx| {
			let mut fwd_g: Vec<Vec<(u16, u32)>> = vec![Vec::new(); n_nodes];
			let mut bwd_g: Vec<Vec<(u16, u32)>> = vec![Vec::new(); n_nodes];
			for (u0, list) in adj_edges.iter().enumerate() {
				for e in list {
					let w = e.alt_lb_int(s_idx);
					let v0 = e.dst_node - 1;
					fwd_g[u0].push((v0, w));
					bwd_g[v0 as usize].push((u0 as u16, w));
				}
			}

			let lm_blobs: Vec<Vec<u8>> = landmarks
				.par_iter()
				.map(|&lm0| {
					let d_from = dijkstra_u16(&fwd_g, lm0);
					let d_to = dijkstra_u16(&bwd_g, lm0);
					let mut blob = Vec::with_capacity(n_nodes * 4);
					for v in d_from {
						blob.extend_from_slice(&v.to_be_bytes());
					}
					for v in d_to {
						blob.extend_from_slice(&v.to_be_bytes());
					}
					blob
				})
				.collect();

			let mut out = Vec::with_capacity(n_landmarks * n_nodes * 4);
			for b in lm_blobs {
				out.extend_from_slice(&b);
			}
			out
		})
		.collect();

	let mut m_alt = Vec::with_capacity(ALL_STYLES.len() * n_landmarks * n_nodes * 4);
	for s_blob in style_alt_tables {
		m_alt.extend_from_slice(&s_blob);
	}

	let graph = MacroGraph { n_landmarks: n_landmarks as u8, n_styles: ALL_STYLES.len() as u8, macro_span: MACRO_SPAN as u8, nodes, m_edges, n_edges, rev_off, rev_edges, cell_dir, m_alt };

	let raw_bytes = graph.encode().len();
	let stats = MacroStats { nodes: graph.nodes.len(), edges: graph.n_edges as usize, cells: graph.cell_dir.len(), landmarks: n_landmarks, raw_bytes, zlib_bytes: 0 };

	Ok((graph, stats))
}

/// Exact integer Dijkstra on a directed graph, returning `u16` distances (`65535` = unreachable or `>= 65535`).
fn dijkstra_u16(adj: &[Vec<(u16, u32)>], start: u16) -> Vec<u16> {
	let n = adj.len();
	let mut dist = vec![u32::MAX; n];
	let mut heap = BinaryHeap::new();
	dist[start as usize] = 0;
	heap.push(IntHeapItem { cost: 0, node: start });
	while let Some(IntHeapItem { cost, node }) = heap.pop() {
		if cost > dist[node as usize] {
			continue;
		}
		for &(dst, w) in &adj[node as usize] {
			let nd = cost.saturating_add(w);
			if nd < dist[dst as usize] {
				dist[dst as usize] = nd;
				heap.push(IntHeapItem { cost: nd, node: dst });
			}
		}
	}
	dist.into_iter().map(|d| if d >= 65535 { 65535 } else { d as u16 }).collect()
}

/// Farthest-Point Sampling of up to `k` landmarks across the macro graph (on undirected balanced LB metric).
fn select_landmarks_fps(n_nodes: usize, adj_edges: &[Vec<MacroEdge>], k: usize) -> Vec<u16> {
	if n_nodes == 0 || k == 0 {
		return Vec::new();
	}
	// Undirected balanced graph for landmark spread.
	let mut ug: Vec<Vec<(u16, u32)>> = vec![Vec::new(); n_nodes];
	for (u0, list) in adj_edges.iter().enumerate() {
		for e in list {
			let w = e.alt_lb_int(1).max(1); // Balanced LB
			let v0 = e.dst_node - 1;
			ug[u0].push((v0, w));
			ug[v0 as usize].push((u0 as u16, w));
		}
	}

	// Pick seed from the largest connected component.
	let mut comp = vec![u32::MAX; n_nodes];
	let mut best_seed = 0u16;
	let mut best_size = 0usize;
	let mut cid = 0u32;
	let mut stack = Vec::new();
	for s in 0..n_nodes {
		if comp[s] != u32::MAX {
			continue;
		}
		comp[s] = cid;
		stack.push(s as u16);
		let mut sz = 0usize;
		while let Some(u) = stack.pop() {
			sz += 1;
			for &(v, _) in &ug[u as usize] {
				if comp[v as usize] == u32::MAX {
					comp[v as usize] = cid;
					stack.push(v);
				}
			}
		}
		if sz > best_size {
			best_size = sz;
			best_seed = s as u16;
		}
		cid += 1;
	}

	// First landmark = farthest node from `best_seed`.
	let d0 = dijkstra_u16(&ug, best_seed);
	let first = (0..n_nodes).filter(|&i| d0[i] < 65535).max_by_key(|&i| (d0[i], usize::MAX - i)).unwrap_or(best_seed as usize) as u16;

	let mut chosen = vec![first];
	let mut min_dist: Vec<u32> = dijkstra_u16(&ug, first).into_iter().map(|d| if d == 65535 { u32::MAX } else { d as u32 }).collect();

	while chosen.len() < k {
		// Pick the reachable node with largest min_dist; if all reachable covered, pick next unvisited node.
		let next_reach = (0..n_nodes).filter(|&i| min_dist[i] < u32::MAX && !chosen.contains(&(i as u16))).max_by_key(|&i| (min_dist[i], usize::MAX - i));
		let next = match next_reach {
			Some(i) if min_dist[i] > 0 => i as u16,
			_ => match (0..n_nodes).find(|&i| !chosen.contains(&(i as u16))) {
				Some(i) => i as u16,
				None => break,
			},
		};
		chosen.push(next);
		let dn = dijkstra_u16(&ug, next);
		for i in 0..n_nodes {
			if dn[i] < 65535 {
				min_dist[i] = min_dist[i].min(dn[i] as u32);
			}
		}
	}

	let _ = CHUNK_SPAN;
	chosen
}
