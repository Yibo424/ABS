'use strict';
// Decides which papers are household finance, and which of the four research topics they touch.
// The evidence is the title, the abstract and the authors' own JEL codes. Every tag records why it was given,
// and the site shows that reason when you point at the tag. To tune the tags, edit the patterns below, then run
// `npm test`, which re-checks them against hand-labelled papers.

const rx = (...parts) => new RegExp(`(?<![\\w-])(?:${parts.join('|')})(?![\\w-])`, 'gi');
const uniq = a => [...new Set(a.map(s => s.toLowerCase().replace(/\s+/g, ' ')))];
const hits = (re, s) => uniq(s.match(re) || []);
const count = (re, s) => (s.match(re) || []).length;

// ── Household finance ────────────────────────────────────────────────────────

// Someone on the household side of a decision.
const ACTOR = rx(
  'households?', 'famil(?:y|ies)', 'consumers?', 'home ?owners?', 'home ?buyers?', 'renters?', 'borrowers?', 'retirees?', 'retired', 'savers?',
  'spous(?:e|es|al)', 'couples', 'individuals’?', 'individual investors?', 'retail (?:investors?|traders?)', 'clients’?', 'policyholders?', 'depositors?',
  'account ?holders?', 'older (?:adults|americans|people|workers)', 'the elderly', 'widows?', 'women', 'workers', 'employees', 'participants', 'parents',
  'students', 'farmers', 'villag(?:es?|ers?)', 'low-income', 'business owners',
);

// Household finance on its own, in a title or an abstract.
const CORE = rx(
  'household (?:finances?|financial|debts?|borrowing|leverage|indebtedness|balance[- ]sheets?|savings?|savers|wealth|portfolios?|credit|investments?|investors?|assets?|insolvenc\\w+|liquidity|deposits?|bankruptc\\w+|spending|risk[- ]taking|stockholding|net worth|economic behaviou?r)', 'household preferences(?! for)',
  'households[’\'] (?:finances|savings?|debts?|wealth|portfolios?|balance sheets?|borrowing|financial \\w+|investments?|debt)',
  'stock ?market participation', 'stock ownership', 'stockholding', 'equity participation', 'participat\\w+ in (?:the )?(?:equity|stock) markets?', '(?:household|individual|personal)s?[’\']? (?:equity|stock) (?:investments?|ownership|holdings?|shares?)', 'investor portfolios',
  'financial (?:literacy|education|knowledge|inclusion|advice|advis[eo]rs?|planning|capability|well-?being|windfalls?|decision[- ]making)', 'robo-?advi\\w+', 'personal finances?',
  'consumer (?:finance|credit|debt|lending|loans?|borrowing|bankruptc\\w+|default)', '(?:individual|personal|consumer|household) insolvenc\\w+', 'bank-household relationships?', 'unsecured (?:consumer )?(?:credit|debt|loans?|borrowing)', 'personal (?:bankruptc\\w+|loans?|credit|savings?)', 'credit cards?', 'payday (?:loans?|lend\\w+)',
  'student (?:loans?|debt|borrow\\w+)', 'auto(?:mobile)? (?:loans?|finance|lending|debt)', 'buy[- ]now,?[- ]pay[- ]later', 'bnpl', 'micro-?(?:finance|credit|loans?|savings?)', 'mobile money', 'peer[- ]to[- ]peer lending', 'p2p lending', 'payroll accounts?', '(?:debt|loan) (?:relief|collection|collectors|repayment)', '(?:student|consumer|household|loan) (?:debt )?forgiveness', 'overdrafts?', 'credit scores?',
  'mortgage (?:borrow\\w+|defaults?|refinanc\\w+|choices?|debt|payments?|relief|modifications?|forbearance|delinquenc\\w+|applica\\w+|holders?|servicing|lock-?in|credit|co-?signing)', 'reverse mortgages?', 'subprime mortgages?', 'refinancing (?:channel|decisions?|mistakes)', '(?:home|mortgage|property) foreclosures?', 'foreclosure (?:prevention|rates?|crisis)', 'home ?owner(?:s|ship)', 'home[- ]equity', 'home[- ]?buy(?:ing|ers?)', 'housing (?:wealth|returns)', 'returns to housing', 'racial (?:housing|wealth|homeownership) gaps?', 'excess savings', 'manufactured homes', 'rent guarantee',
  'retirement (?:savings?|wealth|accounts?|plans?|income|preparedness|planning|contributions?|decisions?|security|benefits?)', '401\\(k\\)s?', 'defined[- ]contribution', 'pension (?:wealth|savings?|contributions?|withdrawals?|investments?|choices?)', 'tax[- ]deferred accounts?', 'annuit(?:y|ies|i[sz]ation)', 'decumulation', 'social security claiming', 'claiming (?:decisions?|ages?)', 'target[- ]date funds?', 'windfall (?:income|gains?)', 'income windfalls?', 'dividend reinvestment', '(?:reinvesting|consuming) (?:or consuming )?dividends', 'life[- ]?cycle (?:savings?|saving behaviou?r|portfolios?|consumption|investing|wealth|insurance)',
  'precautionary (?:savings?|motives?|wealth)', 'buffer[- ]stock (?:savings?|models?|behaviou?r)', 'consumption (?:smoothing|insurance|inequality)', 'consumption[-–]savings?', 'marginal propensit(?:y|ies) to (?:consume|spend|save)', 'mpcs?', 'hand[- ]to[- ]mouth', 'stimulus (?:payments?|checks?|waves)', 'tax rebates?',
  'commitment savings?', 'savings? (?:products?|accounts?|groups?|behaviou?rs?|decisions?)', 'bequests?', 'inheritances?', 'wealth (?:inequality|distribution|mobility|accumulation|gaps?|heterogeneity|shocks?|dynamics|concentration)', 'wealthiest',
  'long-term care insurance', '(?:demand for|choice of) (?:life |health |flood |crop )?insurance', 'insurance (?:choices?|take-?up|demand)', 'index insurance', 'risk[- ]shar\\w+ (?:in|within|among|between) (?:villages?|households?|famil\\w+|couples)', 'informal (?:insurance|risk[- ]sharing|lending|loans?)', 'remittances?', 'intergenerational (?:financial support|transfers?)', 'sports betting', 'gambling (?:behaviou?rs?|habits?|losses|spending|problems?)', 'lottery (?:tickets?|winn\\w+)',
  '(?:households?|consumers?|homeowners?|homebuyers?)[’\'] (?:house price|income|spending) expectations', 'deductible choices?', 'intra-?household (?:financ\\w+|savings?|risk|resource)', 'china household finance survey', 'survey of consumer finances',
);

// What a household finance paper is often about, though other papers use the words too.
const TITLE_STRONG = rx('mortgages?', 'retail (?:investors?|trading|traders?|shareholders?)', 'individual investors?', 'financial decisions?', 'savings?(?! (?:an?|the|our|your|their|lives|jobs|energy|water|time|for the)\\b)', 'low-income borrowers', 'retirement', 'financial advi\\w+', 'cash loans?', 'fintech (?:lending|adoption)', 'predatory lending', 'investor behaviou?rs?', 'retail (?:habitat|execution|orders?|limit orders|order flow|options?|clients?|flows?|participation)', 'ho(?:me|use) price expectations');
const TITLE_WEAK = rx('pensions?', 'consumption', 'windfalls?', '(?:life|flood|home|health|auto) insurance', 'house purchases?', 'gambling', 'debtors?', 'loans?', 'income (?:risk|shocks?)', 'liquidity constraints?', 'borrowing constraints?', 'social security', 'wealth', 'cash (?:transfers?|assistance)', 'credit history', 'inflation expectations', 'portfolio choice', 'investor beliefs?', 'default', 'advis[eo]rs?[’\']?', 'spending', 'financial technolog(?:y|ies)', 'financial information', '(?<!regulatory )forbearance', 'financial distress', 'debt boom', 'risk[- ]taking', 'investment choices?', 'beliefs about the stock market', 'student (?:aid|finance)', 'biased beliefs', 'investor memory', 'returns? expectations', 'equity trades', 'over the life[- ]?cycle');
const TITLE_FAINT = rx('housing', 'homes?', 'house prices?');
const ABSTRACT_WEAK = rx('mortgages?', 'savings?', 'liquid assets?', 'liquidity constraints?', 'income shocks?', 'financial (?:distress|decisions?|choices?|constraints?|assets|stress|mistakes)', 'portfolio choices?', 'risky assets?', 'pensions?', 'house prices?', 'housing', 'consumption', 'wealth', 'defaults?', 'insurance', 'loans?', 'debts?', 'borrowing', 'credit', 'investments?', 'spending');

// Institutions. In a title these say the paper is about them and not about households.
const INSTITUTION = rx('pension (?:funds?|plans?|systems?|assets?|sector)', 'public (?:employee )?pensions?', 'public sector', 'sovereign', 'municipal', 'corporate', 'firms?[’\']?', 'compan(?:y|ies)', '(?<!central )banks?[’\']?', 'insurers?', 'hedge funds?', 'mutual funds?', 'investment funds?', 'fund sector', 'private equity', 'venture capital', 'securiti[sz]ation', 'bond(?:s|holders)?', 'treasur(?:y|ies)', 'stock returns', 'asset returns', 'ceos?', 'managers?', 'governments?', 'mechanisms?', 'macroeconomics?', 'monetary policy', 'trade credit', 'small business(?:es)?(?! owners)', 'micro-?enterprises?');
const NOT_FINANCE = rx('work(?:ing)? from home', 'home visits?', 'homeless', 'home bias', 'food at home', 'home and community', 'shopping from home', 'resource rents?', 'social savings', 'wealth of nations', 'homework', 'information consumption', 'energy consumption', 'food consumption', 'sovereign \\w+ and debt forgiveness', 'household energy \\w+', 'asset (?:and income )?(?:tests|limits)', '(?:un)?employment insurance', 'disability insurance', 'deposit insurance', '(?:adjusted net|genuine) savings?', 'retirement of (?:[\\w-]+ ){1,4}(?:plants?|units|capacity)', 'stable marriages?', 'corporate savings?', 'cash savings?');

// A title that puts households and money together is household finance, whatever the exact words.
const HOUSEHOLD_T = rx('households?[’\']?', 'intra-?household', 'couples[’\']?', 'home ?owners?', 'retirees?[’\']?', 'savers?', 'business owners');
const MONEY_T = rx('financ\\w+', 'macroeconomic expectations', 'income expectations', 'ho(?:me|use) price expectations', 'bonds?', 'holdings?', 'yields?', 'portfolios?', 'wealth', 'debts?', 'loans?', 'credit', 'borrowing', 'lending', 'savings?', 'invest(?:ing|ments?|ors?)', 'stocks?', 'equity', 'assets?', 'deposits?', 'mortgages?', 'insurance', 'spending', 'expenditures?', 'consumption', 'repayments?', 'default', 'risk[- ]taking', 'liquidity', 'money', 'bankruptcy', 'foreclosures?', 'pensions?', 'house prices?', 'collateral');
const RETAIL = /(?<![\w-])(?:(?:retail|individual) (?:investors?|traders?|trades|trading|orders?)|(?:brokerage|retail) (?:clients|accounts))(?![\w-])/i;
const HF_JEL = /^(G5\d?|D14)$/;

function householdFinance(title, abstract, jel) {
  const codes = jel.filter(c => HF_JEL.test(c));
  const t = title.replace(NOT_FINANCE, ' ');
  const core = hits(CORE, t), coreAbs = hits(CORE, abstract);
  const strong = hits(TITLE_STRONG, t), weak = hits(TITLE_WEAK, t), faint = hits(TITLE_FAINT, t);
  const actorT = count(ACTOR, t), actorA = count(ACTOR, abstract), weakAbs = hits(ABSTRACT_WEAK, abstract).length;
  const householdT = /household|consumer|famil|retiree|couple|homeowner|borrower/i.test(t);

  // Codes alone are not enough: AEA journals file many papers on individual behaviour under G51.
  let score = codes.length ? 1.75 : 0;
  const pair = [...hits(HOUSEHOLD_T, t), ...hits(MONEY_T, t)];
  const paired = count(HOUSEHOLD_T, t) > 0 && count(MONEY_T, t) > 0;
  if (core.length) score += 3;
  else if (strong.length || paired) score += 2.5;
  else if (weak.length) score += [1.25, 1.75, 2.5][Math.min(3, weak.length) - 1];
  else if (faint.length) score += 0.5;
  if (actorT && (core.length || strong.length || weak.length || coreAbs.length || weakAbs > 1)) score += 1;
  score += [0, 1.25, 2, 2.5][Math.min(3, coreAbs.length)];
  if (weakAbs >= 2 && actorA >= 2) score += 0.75;
  if (codes.length && /household|famil|couple/i.test(t)) score += 1;
  if (RETAIL.test(abstract)) score += 1.25;
  if (count(INSTITUTION, t) && !householdT && !core.length) score -= /mortgage/i.test(t) ? 0.75 : 1.5;

  const why = [];
  if (codes.length) why.push(`JEL ${codes.join(', ')}`);
  const inTitle = uniq([...core, ...strong, ...(paired ? pair : []), ...weak, ...faint]).filter((x, i, a) => !a.some((y, k) => k < i && y.includes(x)));
  if (inTitle.length) why.push(`title: ${inTitle.slice(0, 2).join(', ')}`);
  if (coreAbs.length) why.push(`abstract: ${coreAbs.slice(0, 3).join(', ')}`);
  return { yes: score >= 2.5, score, why: why.join('; ') };
}

// ── Research topics ──────────────────────────────────────────────────────────

// People and households, as opposed to firms, banks and governments.
const PEOPLE = rx('households?[’\']?', 'intra-?household', 'famil(?:y|ies)', 'farmers?', 'villag(?:es?|ers?)', 'homeowners?', 'borrowers?', 'spous(?:e|es|al)', 'couples', 'consumers?', 'individuals', 'mothers?', 'parents?', 'women', 'the poor', 'poor (?:households|people|families)', 'retirees?', 'widow(?:s|hood)?', 'survivors?', 'residents?');
const FIRMS = rx('firms?[’\']?', 'corporate', 'compan(?:y|ies)', 'banks?[’\']?', 'sovereign', 'municipal', 'exporters?', 'supply chains?', 'industr(?:y|ies|ial)', 'bonds?', 'stock (?:returns|prices)', 'asset pric(?:es|ing)', 'fund(?:s|ing)?', 'employers?', 'manufactur\\w+', 'directors?', 'lab disasters');

const FAMILY = rx(
  'intra-?household', 'within[- ](?:the )?households?', 'household (?:bargaining|decision[- ]making|communication|dynamics)', 'joint (?:household )?decision[- ]making', 'spous(?:e|es|al)[’\']?s?', 'husbands?[’\']?', 'wi(?:fe|ves)[’\']?s?', 'co-wives[’\']?',
  'marital', 'marr(?:y|ies|iages?|ied)', 'divorces?', 'divorced', 'cohabit\\w+', 'couples[’\']?', 'collective (?:household )?models?', 'collective portfolio', 'polyg(?:am|yn)\\w+', 'dowr(?:y|ies)', 'bride ?prices?', '(?:women|wives|mothers)[’\']s (?:household )?(?:power|empowerment|bargaining|agency|autonomy|control)', 'empowering (?:women|mothers|wives)', 'female empowerment', 'power in the household', 'pareto weights?', 'widow(?:s|hood)?',
);
const BELIEFS = rx(
  'portfolio choices?', 'stock ?market participation', 'household portfolios?', 'investor portfolios?', '(?:individuals?|households?)[’\'] equity investment', 'stockholding', 'own stocks', 'household risk[- ]taking', 'retirees[’\'] risk[- ]taking', 'local returns',
  '(?:households?|consumers?|individuals?|investors?|retail|subjective|survey|borrowers?|homebuyers?)[’\']? (?:expectations?|beliefs?|models? of)', '(?:biased|macroeconomic|return|house price|housing|income|labor market|equity premium) expectations', 'expectations? and wealth', 'belief (?:formation|disagreements?|heterogeneity|distortions?|updating|overreaction)', 'heterogeneous (?:beliefs|expectations)', 'disagreements?', 'mental models?', '(?:investors?|traders?|return|belief)s? extrapolat\\w+', 'extrapolat(?:ors|ive) (?:beliefs|expectations|investors|and contrarians)', 'extrapolation, and bubbles', 'inflation expectations of (?:households|consumers)', 'household inflation expectations', 'financial advice', 'beliefs about the (?:economy|stock market)',
);
const BELIEFS_IF_HF = rx('biased beliefs', 'investor memory', 'expectations', 'beliefs?');
const DISASTER = rx('natural disasters?', 'disaster (?:relief|risk|aid|experiences?|exposure|victims?|prevention|recovery|assistance)', 'historical disasters', 'earthquakes?', 'flood(?:s|ing)?', 'hurricanes?', 'cyclones?', 'typhoons?', 'wildfires?', 'droughts?', 'heat ?waves?', 'extreme (?:heat|weather|temperatures?)', 'famines?', '(?:climate|weather|rainfall|agricultural|covariate|crop(?: yield)?) shocks?', 'crop (?:failures?|loss(?:es)?)');
const SHOCK = rx('(?:health|income|economic|price|energy|idiosyncratic|financial|household-level|earnings|mortality|employment|labou?r market) shocks?', 'job loss(?:es)?', 'energy crisis', 'widowhood', 'loss strikes', 'climate (?:risk|losses)');
const COPING = rx('resilien\\w+', 'coping', 'cop(?:e|es) with', 'consumption (?:smoothing|insurance|risk)', 'risk[- ]shar\\w+', 'informal (?:insurance|risk[- ]sharing)', 'safety nets?', 'social protection', 'cash transfers?', 'cash assistance', 'guaranteed income', 'poverty (?:traps?|graduation)', 'seasonal poverty', 'vulnerab\\w+', 'emergency savings?', 'index insurance', 'crop insurance', 'flood insurance', 'household relief', '(?:agricultural|index-based livestock) insurance', 'livestock insurance', 'self-insurance', 'precautionary savings?');
const CHINA = rx('china(?:[’\']s)?', 'chinese', 'chfs', 'cfps', 'charls', 'hukou');
const IN_CHINA = /(?:households|investors|families|individuals|farmers|borrowers|consumers|workers|villages|couples|women) (?:in|from|across) (?:rural |urban )?china(?![\w-])/i;
const CHINA_PEOPLE = rx('households?[’\']?', 'famil(?:y|ies)', 'marriages?', 'divorces?', 'fertility', 'child(?:ren)?(?:[’\']s)?', 'parent(?:s|al)?', 'women', 'gender', 'villages?', 'labou?r supply', 'human capital', 'incomes?', 'migra(?:nts?|tion)', 'rural', 'hukou', 'consumers?', 'consumption', 'savings?', 'housing', 'home-?(?:buying|purchase|owners?)', 'house purchase', 'wealth', 'poverty', 'inequality', 'education(?:al)?', 'intergenerational', 'elderly', 'pensions?', 'health insurance', 'microfinance', 'credit card', 'auto insurance', 'investors?');

function topicsOf(title, abstract, jel, hf, finance) {
  const out = {};
  title = title.replace(/stable (?:marriages?|matching)/gi, ' ');
  const people = count(PEOPLE, title) * 2 + count(PEOPLE, abstract);
  const aboutFirms = count(FIRMS, title) > 0 && !/household|famil|consumer|couple|spous/i.test(title);
  const add = (key, terms) => { out[key] = uniq(terms).slice(0, 3).join(', '); };

  const fT = hits(FAMILY, title), fA = hits(FAMILY, abstract), fJ = jel.filter(c => /^(D13|J12)$/.test(c));
  if (fT.length || fA.length >= 3 || (fA.length >= 1 && fJ.length)) add('family', [...fT, ...fJ.map(c => 'JEL ' + c), ...fA]);

  const bT = hits(BELIEFS, title), bA = hits(BELIEFS, abstract), bJ = jel.filter(c => /^(D84|G11|G41)$/.test(c));
  if (hf) bT.push(...hits(BELIEFS_IF_HF, title));
  // "Disagreement" and "belief updating" are also topics in pure theory; those papers have nothing about money in them.
  const money = hf || finance || /invest|stock|portfolio|asset|household|consumer|inflation|macroeconom|trading|financ|income|labou?r market/i.test(title + ' ' + abstract);
  if (money && !/politic|electoral|moral|legal|voter/i.test(title) && !(aboutFirms && !hf) &&
      (bT.length || (bA.length >= 2 && (hf || bJ.length)) || (bA.length && bJ.length && hf))) add('beliefs', [...bT, ...bJ.map(c => 'JEL ' + c), ...bA]);

  const dT = hits(DISASTER, title), sT = hits(SHOCK, title), cT = hits(COPING, title);
  const sA = [...hits(DISASTER, abstract), ...hits(SHOCK, abstract)], cA = hits(COPING, abstract);
  if (!aboutFirms && (dT.length || (sT.length && (people >= 2 || (hf && people))) || (cT.length && (people >= 2 || !abstract)) || (sA.length && cA.length && people >= 3))) add('shocks', [...dT, ...sT, ...cT, ...sA, ...cA]);

  const zT = hits(CHINA, title.replace(/china shock/gi, '')), zA = count(CHINA, abstract.replace(/china shock/gi, ''));
  const zP = hits(CHINA_PEOPLE, title).length ? 3 : /tariff|trade|currenc|renminbi|global/i.test(title) ? 0 : hits(CHINA_PEOPLE, abstract).length;
  if (!aboutFirms && ((zT.length || zA >= 2) && zP >= 3 || IN_CHINA.test(abstract))) add('china', [...zT, zT.length ? '' : 'china (abstract)'].filter(Boolean).concat(hits(CHINA_PEOPLE, title)));
  return out;
}

const TOPICS = [
  { key: 'family',  label: 'Family decisions',     about: 'Spouses, bargaining power, marriage and divorce, who decides' },
  { key: 'beliefs', label: 'Beliefs & portfolios', about: 'Household and investor expectations, disagreement, stock market participation, portfolio choice' },
  { key: 'shocks',  label: 'Shocks & resilience',  about: 'Disasters, health and income shocks, coping, insurance, poverty' },
  { key: 'china',   label: 'China',                about: 'Households and people in China' },
];

// { householdFinance, topics: [...], why: { hf: '...', family: '...' } }
function tag({ title, abstract, jel = [], kind = 'article', category, subCategory }) {
  // Physics, computer science and engineering papers that arXiv cross-lists to economics are left untagged.
  const outside = category === 'arxiv' && subCategory && !/^(econ|q-fin)\./.test(subCategory);
  if (kind !== 'article' || outside) return { householdFinance: false, topics: [], why: {} };
  const hf = householdFinance(title, abstract || '', jel);
  const topics = topicsOf(title, abstract || '', jel, hf.yes, category === 'finance');
  return { householdFinance: hf.yes, topics: TOPICS.map(t => t.key).filter(k => topics[k]), why: { ...(hf.yes && { hf: hf.why }), ...topics } };
}

module.exports = { tag, householdFinance, TOPICS };
