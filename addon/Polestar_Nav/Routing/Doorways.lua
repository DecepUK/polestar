-- Reviewed walks through openings narrower than one walking cell. The first point
-- is on the street. Each segment has room for a player at any offset up to width.
-- Counter targets can only be approached from the last point, never walked through.
local _, ns = ...
ns.doorways = {
	[0] = {
		{
			-- Ironforge, Stonefire Tavern. The lower opening is portal 49,
			-- below the balcony. The sill rises a quarter yard from the street.
			width = .5,
			sill = 2,
			path = {
				{-4847.917, -883.33, 501.66},
				{-4849.59, -880.40, 501.66},
				{-4850.15, -875.90, 501.91},
				{-4850.90, -869.8, 501.91},
				{-4849.19, -868.05, 501.91},
				{-4842.30, -861, 501.91},
				{-4841.12, -860.68, 501.91},
			},
			counter = {
				{-4840.85, -859.07, 502},
				{-4840.7, -857.1, 502},
			},
		},
	},
}

-- Surveyed sign faces on the Ironforge pavement, with the pavement height.
ns.meshFaces = {
	[0] = { {-4866.847,-1107.031,502}, {-4864.583,-1106.652,502}, {-4866.632,-1108.366,502} },
}
