'use strict';

// INTENTIONALLY VULNERABLE. Compare side by side with secure.js.
// check* functions return an error message, or null to allow the action.

function checkBuy(player, itemId, item, quantity) {
  // FLAW 1: quantity > 0 is never checked, so a negative quantity pays the player.
  // FLAW 2: item.maxPerPurchase is never enforced.
  // FLAW 3: player.stock is never checked, so sold out items can still be bought.
  // FLAW 4: item.unique is never enforced, so a one-time item can be bought again.
  return null;
}

function checkHarvest(plot, now, config) {
  // FLAW 5: the time elapsed since plot.plantedAt is never checked.
  return null;
}

function checkDailyReward(player, now, config) {
  // FLAW 6: player.lastClaimedAt is never checked, so the reward can be claimed forever.
  return null;
}

function fightGold(goldEarned, config) {
  // FLAW 7: the reward is whatever the client says it is.
  return goldEarned;
}

module.exports = { checkBuy, checkHarvest, checkDailyReward, fightGold };
