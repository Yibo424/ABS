'use strict';
const test = require('node:test'), assert = require('node:assert');
const { tag } = require('../lib/tags');
const papers = require('./fixtures/labelled.json');

// hf: true or false as judged by hand from title and abstract; abstractTerms: the phrases of the abstract that the rules look at.
const run = p => tag({ title: p.title, abstract: p.abstractTerms && p.abstractTerms.join(' | '), jel: p.jel });

test('household finance tags agree with the hand labels', () => {
  let right = 0; const wrong = [], missed = [];
  for (const p of papers.filter(p => p.hf !== null)) {
    const yes = run(p).householdFinance;
    if (yes && p.hf) right++; else if (yes) wrong.push(p.title); else if (p.hf) missed.push(p.title);
  }
  const precision = right / (right + wrong.length), recall = right / (right + missed.length);
  console.log(`precision ${(precision * 100).toFixed(0)}%, recall ${(recall * 100).toFixed(0)}%\nwrong: ${wrong.join('; ')}\nmissed: ${missed.join('; ')}`);
  assert.ok(precision >= 0.92 && recall >= 0.95);
});

test('papers at the heart of the research carry the right topics', () => {
  for (const p of papers.filter(p => p.topics)) for (const t of p.topics) assert.ok(run(p).topics.includes(t), `${t}: ${p.title}`);
});

test('look-alikes are left alone', () => {
  for (const title of ['Working from Home and Productivity', 'Public Employee Pensions and Municipal Insolvency', 'Homelessness and the Labor Market', 'Optimal Retirement of European Fossil Fuel Power Plants', 'Corporate Savings and Investment']) assert.equal(tag({ title, abstract: null }).householdFinance, false, title);
  assert.deepEqual(tag({ title: 'Continuity of stable marriage correspondences', abstract: null }).topics, []);
  assert.deepEqual(tag({ title: 'Correction to: Household Debt and Consumption', kind: 'correction' }).topics, []);
  assert.equal(tag({ title: 'Thermodynamic description of wealth inequality', abstract: null, category: 'arxiv', subCategory: 'cond-mat.stat-mech' }).householdFinance, false);
});

test('every tag says why', () => {
  const t = tag({ title: 'Household Debt in China: Evidence from Couples', abstract: null, jel: ['D14'] });
  assert.ok(t.householdFinance && t.topics.includes('china') && t.topics.includes('family'));
  assert.match(t.why.hf, /JEL D14.*household debt/);
});
