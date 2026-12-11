"use strict";
const assert = require('node:assert/strict');
const fs = require('node:fs');
const serverSource = fs.readFileSync('server.js', 'utf8');
const clientSource = fs.readFileSync('public/client.js', 'utf8');
const htmlSource = fs.readFileSync('public/index.html', 'utf8');
const {
  FEATURE_COUNT, createModel, buildFeatures, predict, train, rankShorts, feedbackLabel
} = require('./shorts-neural-network');

const itemA = { id: 'a', title: 'gatos jugando', caption: 'gato divertido', owner: 'Michi', duration: 18, likesCount: 12, commentsCount: 3, createdAt: new Date().toISOString() };
const itemB = { id: 'b', title: 'carreras de autos', caption: 'coches veloces', owner: 'Racer', duration: 9, likesCount: 2, commentsCount: 0, createdAt: new Date().toISOString() };
const featuresA = buildFeatures(itemA);
const featuresB = buildFeatures(itemB);
assert.equal(featuresA.length, FEATURE_COUNT, 'feature vector has the expected neural input size');
assert.ok(featuresA.every((value) => Number.isFinite(value) && value >= 0 && value <= 1), 'features are finite and normalized');
assert.notDeepEqual(featuresA, featuresB, 'different short descriptions create different inputs');

const model = createModel();
const initial = predict(model, featuresA);
for (let index = 0; index < 40; index += 1) train(model, featuresA, 1, { epochs: 8, learningRate: 0.04 });
const learnedPositive = predict(model, featuresA);
assert.ok(learnedPositive > initial, 'backpropagation increases the score for a repeatedly liked example');
for (let index = 0; index < 40; index += 1) train(model, featuresB, 0, { epochs: 8, learningRate: 0.04 });
assert.ok(predict(model, featuresB) < learnedPositive, 'backpropagation learns to lower the score for a disliked example');
assert.equal(model.trainedExamples, 80, 'training counts persisted feedback examples');

const freshModel = createModel();
const exploration = rankShorts([itemA, itemB], freshModel, { limit: 1 });
assert.equal(exploration.mode, 'exploration', 'fresh models start in random exploration mode');
train(freshModel, featuresA, 1);
train(freshModel, featuresB, 0);
train(freshModel, featuresA, 1);
train(freshModel, featuresB, 0);
const personalized = rankShorts([itemA, itemB], freshModel, { limit: 2 });
assert.equal(personalized.mode, 'personalized', 'the model switches to personalized ranking after learning');
assert.deepEqual(feedbackLabel('watch', 0.9), 0.98, 'long watches are strong positive feedback');
assert.deepEqual(feedbackLabel('watch', 0.05), 0.08, 'fast swipes are negative feedback');
assert.equal(feedbackLabel('like'), 1, 'likes are positive feedback');
assert.equal(feedbackLabel('dislike'), 0, 'dislikes are negative feedback');
assert.equal(feedbackLabel('unknown'), null, 'unknown signals are rejected');

const paged = rankShorts([itemA, itemB], freshModel, { limit: 1, exclude: new Set(['a', 'b']) });
assert.equal(paged.items.length, 0, 'recommendation paging does not repeat excluded videos');
assert.equal(paged.hasMore, false, 'paging reports when no unseen videos remain');
assert.ok(serverSource.includes("app.get('/api/shorts/recommendations'") && serverSource.includes("app.post('/api/shorts/:id/feedback'"), 'server exposes recommendation and interaction-learning endpoints');
assert.ok(serverSource.includes('shorts-ai.json') && serverSource.includes('train(profile.model, buildFeatures(item), label'), 'neural model weights and feedback are persisted');
assert.ok(clientSource.includes('loadMoreShorts') && clientSource.includes('appendShortsViewerItems(fresh)') && clientSource.includes('sendShortsAiFeedback'), 'viewer requests and appends the next personalized page as the user swipes');
assert.ok(htmlSource.includes('id="shortsAiStatus"') && htmlSource.includes('RECOMENDADOS PARA TI'), 'Shorts UI labels the personalized recommendation feed');
console.log('Shorts neural recommender tests: 19/19 passed');
