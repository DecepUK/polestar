-- Incoming segments stay indexed by their landing through Follow.Smooth.
-- Published markers sit at departure, measured in the follower's horizontal yards.
local _, ns = ...
local Actions = {}
ns.Nav.RouteActions = Actions

function Actions.Record(xs, i, cls, a, b, water, covered)
	local kind
	if cls == 4 then
		kind = not water and type(a) == "number" and type(b) == "number" and a - b > 14.57 and "drop_high" or "drop"
	elseif cls == 3 or cls == 6 then
		kind = "jump"
	elseif cls == 7 then
		kind = "lift"
	elseif cls == 5 or covered then
		kind = "inside"
	end
	if kind then
		xs.actions = xs.actions or {}
		xs.actions[i] = kind
	end
end

function Actions.Live(xs, i, prev, p)
	if i < 2 or type(prev) ~= "table" then return end
	Actions.Record(xs, i, p.boarding and 7 or p.cls, prev.z, p.z, p.waterDrop,
		p.roof or (prev.covered == true and p.covered == true))
end

local function measure(pts)
	local yards = pts.yards or { 0 }
	for i = #yards + 1, #pts do
		local a, b = pts[i-1], pts[i]
		yards[i] = yards[i-1] + math.sqrt((b[2] - a[2])^2 + (b[3] - a[3])^2)
	end
	pts.yards = yards
	return yards
end

local function mark(pts, kind, i)
	local p = pts[i]
	local list = pts.markers or {}
	pts.markers = list
	-- A passage is only confirmed after its last short gap. Put the
	-- entrance before any actions we have already seen inside it.
	local at = #list + 1
	while at > 1 and list[at-1].i > i do
		list[at] = list[at-1]
		at = at - 1
	end
	list[at] = { kind = kind, i = i, map = p[1], x = p[2], y = p[3], along = pts.yards[i] }
end

-- Travel can split a lift into a walk to the platform, a vertical ride
-- (no drawable line), and a walk from the landing. Mark the approach.
function Actions.Board(pts)
	if #pts < 2 then return end
	measure(pts)
	mark(pts, "lift", #pts)
end

local function passage(pts, first, last)
	local yards = pts.yards
	if not first or yards[first] <= 0 or yards[last] - yards[first] < 20 then return end
	mark(pts, "cave", first)
	-- Each segment ending at i shares the same entrance. Gaps within the
	-- passage dim with it, and the whole passage lights up at the threshold.
	pts.indoor = pts.indoor or {}
	for i = first + 1, last do pts.indoor[i] = yards[first] end
end

-- Once per published geometry. Offset maps a split walk's indices back
-- onto the original walk, accounting for an inserted boarding point.
function Actions.Publish(pts, actions, offset)
	if not actions then return end
	local yards, first, last = measure(pts)
	for i = 2, #pts do
		local kind = actions[i + offset]
		if first and yards[i-1] - yards[last] > 10 then
			passage(pts, first, last)
			first = nil
		end
		if kind == "inside" then
			first, last = first or i-1, i
		elseif kind and not (kind == "lift" and i == 2 and offset > 0) then
			mark(pts, kind, i-1)
		end
	end
	passage(pts, first, last)
end
