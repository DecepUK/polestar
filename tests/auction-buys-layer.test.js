'use strict';
const { test } = require('node:test');
const { runAddon } = require('./helpers/lua');

test('wrapped auction details and prices fit above the next item with Search showing (#6467)', () => {
	runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		login: true,
		script: `
			local P = Polestar
			local quest = { { title = "Anthion's Strange Request" } }
			P.AuctionBuys.List = function()
				return {
					{ item = 11371, name = "Dark Iron Bar", need = 3, have = 0, why = "made", quests = quest },
					{ item = 14342, name = "Mooncloth", need = 3, have = 0, why = "made", quests = quest },
				}
			end
			P.Materials.Price = function() return 66193, { source = "auctionator" } end
			P.Materials.AuctionFrame = function() return true end
			P.Materials.CanSearch = function() return true end
			P.UI.AuctionBuys.Show()
			local f = PolestarAuctionBuys
			local r = f.rows[1]
			for _, label in ipairs({ r.Title, r.Why, r.Price }) do
				label:SetFont(STANDARD_TEXT_FONT, 15, "")
			end
			P.UI.AuctionBuys.Layout()
			local _, _, _, _, nextY = f.rows[2]:GetPoint()
			-- Measure the lines drawn between the icon and the Search button independently.
			local width = f.Body:GetWidth() - P.Widgets.ScrollBarRoom(f.Scroll) - r.Item:GetWidth() - 10 - r.Search:GetWidth() - 8
			local bottom = 5 + 3 + 3
			for _, label in ipairs({ r.Title, r.Why, r.Price }) do
				label:SetWidth(width)
				bottom = bottom + label:GetStringHeight()
			end
			assert(r.Why:GetNumLines() > 1 and r.Price:GetNumLines() > 1)
			assert(-nextY >= bottom, "the next item overlaps the wrapped price")
		`,
	});
});

test('the auction shopping list stays below bags when opened manually or docked', () => {
	runAddon({
		stubs: ['stub_world.lua'],
		addons: ['Polestar'],
		login: true,
		script: `
			local P = Polestar
			P.AuctionBuys.On = function() return true end
			P.AuctionBuys.List = function()
				return { { item = 4306, name = "Silk Cloth", need = 5, have = 0, quests = {} } }
			end

			P.UI.AuctionBuys.Show()
			local list = PolestarAuctionBuys
			assert(list:IsShown() and list:GetFrameStrata() == "LOW", "the floating list must sit below bag windows")

			P.UI.AuctionBuys.Hide()
			AuctionHouseFrame = CreateFrame("Frame", nil, UIParent)
			AuctionHouseFrame:Show()
			stub.fire("AUCTION_HOUSE_SHOW")
			stub.advance(0.1)
			local point, anchor, relativePoint = list:GetPoint()
			assert(list:IsShown() and list:GetFrameStrata() == "LOW", "the docked list must still sit below bag windows")
			assert(point == "TOPLEFT" and anchor == AuctionHouseFrame and relativePoint == "TOPRIGHT",
				"the list still docks beside the Auction House")

			stub.fire("AUCTION_HOUSE_CLOSED")
			assert(not list:IsShown(), "the docked list closes with the Auction House")
		`,
	});
});
