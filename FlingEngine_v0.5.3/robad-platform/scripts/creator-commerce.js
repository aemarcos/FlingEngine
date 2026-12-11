'use strict';

const MAX_CREATOR_OBJECT_PRICE = 100000;
const MIN_CREATOR_ITEM_PRICE = 140;
const MAX_OWNED_GAME_OBJECTS = 10000;

function normalizePaidObject(entry) {
  const enabled = entry?.saleEnabled === true;
  const requested = Number(entry?.salePrice);
  const salePrice = enabled && Number.isFinite(requested)
    ? Math.max(MIN_CREATOR_ITEM_PRICE, Math.min(MAX_CREATOR_OBJECT_PRICE, Math.round(requested)))
    : 0;
  return { saleEnabled: enabled && salePrice > 0, salePrice };
}

function normalizeEconomyAccount(account) {
  if (!account || typeof account !== 'object') throw new TypeError('La cuenta no es válida.');
  account.coins = Math.max(0, Math.floor(Number(account.coins) || 0));
  account.creatorCoins = Math.max(0, Math.floor(Number(account.creatorCoins) || 0));
  account.salesCoins = Math.max(0, Math.floor(Number(account.salesCoins) || 0));
  if (!Array.isArray(account.ownedItems)) account.ownedItems = [];
  if (!Array.isArray(account.ownedGameObjects)) account.ownedGameObjects = [];
  return account;
}

function settleCreatorPurchase({ buyer, seller, product, buyerUsername, sellerUsername, kind, gameId = '', now = new Date() }) {
  if (!buyer || !seller || !product || !product.id) throw new Error('No se pudo verificar la compra.');
  const buyerKey = String(buyerUsername || '').trim().toLowerCase();
  const sellerKey = String(sellerUsername || product.owner || '').trim().toLowerCase();
  if (!buyerKey || !sellerKey) throw new Error('No se pudieron verificar las cuentas.');
  if (buyerKey === sellerKey) throw new Error('No puedes comprar tu propio objeto.');

  const price = Math.floor(Number(product.price));
  if (!Number.isSafeInteger(price) || price < 0 || price > MAX_CREATOR_OBJECT_PRICE || (price > 0 && price < MIN_CREATOR_ITEM_PRICE) || (kind === 'world-object' && price < MIN_CREATOR_ITEM_PRICE)) throw new Error(`El precio mínimo de un objeto de pago es ${MIN_CREATOR_ITEM_PRICE} Robad Coins.`);

  normalizeEconomyAccount(buyer);
  normalizeEconomyAccount(seller);
  const worldObject = kind === 'world-object';
  const ownershipKey = `${String(gameId)}:${String(product.id)}`;
  const alreadyOwned = worldObject
    ? buyer.ownedGameObjects.includes(ownershipKey)
    : buyer.ownedItems.includes(String(product.id));
  if (alreadyOwned) throw new Error('Ya tienes este objeto.');
  if (worldObject && buyer.ownedGameObjects.length >= MAX_OWNED_GAME_OBJECTS) throw new Error('Has alcanzado el límite de objetos desbloqueados.');
  if (buyer.coins < price) throw new Error('No tienes suficientes Robad Coins.');

  buyer.coins -= price;
  if (worldObject) buyer.ownedGameObjects.push(ownershipKey);
  else buyer.ownedItems.push(String(product.id));
  // Creator proceeds are credited only to the creator ACoins wallet. They are
  // not also minted as spendable Robad Coins.
  if (price > 0) {
    seller.creatorCoins += price;
    seller.salesCoins += price;
  }
  product.sales = Math.max(0, Math.floor(Number(product.sales) || 0)) + 1;

  return {
    transactionId: `sale-${require('node:crypto').randomUUID()}`,
    kind: worldObject ? 'world-object' : 'catalog-item',
    buyer: String(buyerUsername).slice(0, 24),
    seller: String(sellerUsername).slice(0, 24),
    gameId: String(gameId || '').slice(0, 100),
    itemId: String(product.id).slice(0, 120),
    itemName: String(product.name || 'Objeto').slice(0, 64),
    amount: price,
    buyerCurrency: 'Robad Coins',
    creatorCurrency: 'AEmarcos Coins',
    status: 'completed',
    createdAt: now.toISOString()
  };
}

module.exports = {
  MAX_CREATOR_OBJECT_PRICE,
  MIN_CREATOR_ITEM_PRICE,
  MAX_OWNED_GAME_OBJECTS,
  normalizePaidObject,
  normalizeEconomyAccount,
  settleCreatorPurchase
};
