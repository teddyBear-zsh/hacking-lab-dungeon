'use strict';

// Fixed version of vulnerable.js, same interface.
// check* functions return an error message, or null to allow the action.

function checkBuy(player, itemId, item, quantity) {
  // FIX 1: only positive quantities.
  if (quantity <= 0) return 'Quantity must be greater than zero';
  // FIX 2: enforce the per purchase limit.
  if (quantity > item.maxPerPurchase) return `Limit of ${item.maxPerPurchase} per purchase`;
  // FIX 4: a unique item can only be owned once (checked before stock for a clearer message).
  if (item.unique && (player.inventory[itemId] > 0 || quantity > 1)) return 'You can only own one of this item';
  // FIX 3: never sell more than the remaining stock.
  if (quantity > player.stock[itemId]) return 'Not enough stock';
  return null;
}

function checkHarvest(plot, now, config) {
  // FIX 5: growth is measured with the server clock and the server side plantedAt.
  if (now - plot.plantedAt < config.growthSeconds * 1000) return 'Crop is not ready yet';
  return null;
}

function checkDailyReward(player, now, config) {
  // FIX 6: enforce the cooldown since the last claim.
  if (player.lastClaimedAt !== null && now - player.lastClaimedAt < config.dailyRewardCooldownSeconds * 1000) {
    return 'Daily reward already claimed';
  }
  return null;
}

function fightGold(goldEarned, config) {
  // FIX 7: ignore the client value; the server decides the reward.
  return config.fightReward;
}

module.exports = { checkBuy, checkHarvest, checkDailyReward, fightGold };
