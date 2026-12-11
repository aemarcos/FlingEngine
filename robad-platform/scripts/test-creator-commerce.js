'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const { normalizePaidObject, settleCreatorPurchase, MAX_CREATOR_OBJECT_PRICE, MIN_CREATOR_ITEM_PRICE, MAX_OWNED_GAME_OBJECTS } = require('./creator-commerce');

assert.deepEqual(normalizePaidObject({ saleEnabled: false, salePrice: 40 }), { saleEnabled: false, salePrice: 0 });
assert.deepEqual(normalizePaidObject({ saleEnabled: true, salePrice: 12.6 }), { saleEnabled: true, salePrice: MIN_CREATOR_ITEM_PRICE });
assert.deepEqual(normalizePaidObject({ saleEnabled: true, salePrice: MAX_CREATOR_OBJECT_PRICE * 2 }), { saleEnabled: true, salePrice: MAX_CREATOR_OBJECT_PRICE });

const buyer = { coins: 1000, ownedItems: [], ownedGameObjects: [] };
const seller = { coins: 25, creatorCoins: 0, salesCoins: 0 };
const product = { id: 'block-1', name: 'Puerta premium', owner: 'creator', price: MIN_CREATOR_ITEM_PRICE, sales: 0 };
const tx = settleCreatorPurchase({ buyer, seller, product, buyerUsername: 'player', sellerUsername: 'creator', kind: 'world-object', gameId: 'game-1', now: new Date('2026-12-01T12:00:00.000Z') });
assert.equal(buyer.coins, 1000 - MIN_CREATOR_ITEM_PRICE);
assert.deepEqual(buyer.ownedGameObjects, ['game-1:block-1']);
assert.equal(seller.coins, 25, 'Las ganancias no deben duplicarse como Robad Coins.');
assert.equal(seller.creatorCoins, MIN_CREATOR_ITEM_PRICE);
assert.equal(seller.salesCoins, MIN_CREATOR_ITEM_PRICE);
assert.equal(product.sales, 1);
assert.equal(tx.amount, MIN_CREATOR_ITEM_PRICE);
assert.equal(tx.buyerCurrency, 'Robad Coins');
assert.equal(tx.creatorCurrency, 'AEmarcos Coins');
assert.throws(() => settleCreatorPurchase({ buyer: { coins: 1000, ownedItems: [] }, seller: { creatorCoins: 0, salesCoins: 0 }, product: { ...product, id: 'under-minimum', price: MIN_CREATOR_ITEM_PRICE - 1 }, buyerUsername: 'player2', sellerUsername: 'creator', kind: 'catalog-item' }), /precio mínimo.*140/);
assert.throws(() => settleCreatorPurchase({ buyer, seller, product, buyerUsername: 'player', sellerUsername: 'creator', kind: 'world-object', gameId: 'game-1' }), /Ya tienes este objeto/);
assert.throws(() => settleCreatorPurchase({ buyer: { coins: 100 }, seller, product, buyerUsername: 'creator', sellerUsername: 'creator', kind: 'world-object', gameId: 'game-1' }), /propio objeto/);
assert.throws(() => settleCreatorPurchase({ buyer: { coins: 2 }, seller, product, buyerUsername: 'other', sellerUsername: 'creator', kind: 'world-object', gameId: 'game-1' }), /suficientes/);
const fullBuyer = { coins: 100, ownedItems: [], ownedGameObjects: Array.from({ length: MAX_OWNED_GAME_OBJECTS }, (_, i) => `g:${i}`) };
assert.throws(() => settleCreatorPurchase({ buyer: fullBuyer, seller, product: { ...product, id: 'another-block' }, buyerUsername: 'other-player', sellerUsername: 'creator', kind: 'world-object', gameId: 'game-1' }), /límite de objetos/);
const freeBuyer = { coins: 5, ownedItems: [] };
const freeSeller = { creatorCoins: 0, salesCoins: 0 };
const freeProduct = { id: 'free-1', name: 'Modelo gratis', price: 0, sales: 0 };
settleCreatorPurchase({ buyer: freeBuyer, seller: freeSeller, product: freeProduct, buyerUsername: 'visitor', sellerUsername: 'creator', kind: 'catalog-item' });
assert.equal(freeBuyer.coins, 5);
assert.deepEqual(freeBuyer.ownedItems, ['free-1']);
assert.equal(freeSeller.creatorCoins, 0);

// Guard the complete Studio -> in-world prompt -> server purchase path against accidental disconnects.
const server = fs.readFileSync('server.js', 'utf8');
const html = fs.readFileSync('public/index.html', 'utf8');
const client = fs.readFileSync('public/client-v1.9.104.js', 'utf8');
assert.match(server, /app\.post\('\/api\/games\/:gameId\/objects\/:objectId\/buy'/);
assert.match(server, /object\.saleEnabled !== true/);
assert.match(server, /settleCreatorPurchase\(/);
assert.match(server, /economy-transactions\.json/);
assert.match(html, /studioPropSaleEnabled/);
assert.match(html, /worldPurchaseOverlay/);
assert.match(client, /tryBuyWorldObjectAt/);
assert.match(client, /confirmWorldPurchase/);
assert.match(client, /saleEnabled = Boolean/);
assert.match(html, /studioPropSalePrice[^>]*min=\"140\"/);

console.log('Creator commerce: OK (economy, limits, Studio, prompt, and server endpoint)');
