'use strict';
// Journals are read from Crossref by ISSN. To add one, add a line here: nothing else changes.
// `abs` is the Academic Journal Guide 2024 rating. `schedule` is shown in the "About the data" panel.
// `slowPrint` marks journals that print some papers more than a year after posting them online; those papers are
// listed again on the day their issue comes out (see fetchReprints in fetchers.js).
const JOURNALS = [
  { key: 'aer',          issn: '0002-8282', journal: 'AER',          journalFull: 'American Economic Review',                         abs: '4*', category: 'economics', schedule: 'When each issue is released' },
  { key: 'econometrica', issn: '0012-9682', journal: 'Econometrica', journalFull: 'Econometrica',                                     abs: '4*', category: 'economics', schedule: 'When each issue is released' },
  { key: 'jpe',          issn: '0022-3808', journal: 'JPE',          journalFull: 'Journal of Political Economy',                     abs: '4*', category: 'economics', schedule: 'As soon as a paper is posted as accepted' },
  { key: 'qje',          issn: '0033-5533', journal: 'QJE',          journalFull: 'Quarterly Journal of Economics',                   abs: '4*', category: 'economics', schedule: 'Advance articles, as posted' },
  { key: 'restud',       issn: '0034-6527', journal: 'REStud',       journalFull: 'Review of Economic Studies',                       abs: '4*', category: 'economics', schedule: 'Advance articles, as posted' },
  { key: 'jf',           issn: '0022-1082', journal: 'JF',           journalFull: 'Journal of Finance',                               abs: '4*', category: 'finance',   schedule: 'Early View, as posted' },
  { key: 'jfe',          issn: '0304-405X', journal: 'JFE',          journalFull: 'Journal of Financial Economics',                   abs: '4*', category: 'finance',   schedule: 'Articles in press, as posted' },
  { key: 'rfs',          issn: '0893-9454', journal: 'RFS',          journalFull: 'Review of Financial Studies',                      abs: '4*', category: 'finance',   schedule: 'Advance articles, as posted', slowPrint: true },
  { key: 'aejapp',       issn: '1945-7782', journal: 'AEJ:Applied',  journalFull: 'American Economic Journal: Applied Economics',     abs: '4',  category: 'economics', schedule: 'When each issue is released' },
  { key: 'aejmacro',     issn: '1945-7707', journal: 'AEJ:Macro',    journalFull: 'American Economic Journal: Macroeconomics',        abs: '4',  category: 'economics', schedule: 'When each issue is released' },
  { key: 'econj',        issn: '0013-0133', journal: 'Econ Journal', journalFull: 'Economic Journal',                                 abs: '4',  category: 'economics', schedule: 'Advance articles, as posted', slowPrint: true },
  { key: 'jeea',         issn: '1542-4766', journal: 'JEEA',         journalFull: 'Journal of the European Economic Association',     abs: '4',  category: 'economics', schedule: 'Advance articles, as posted' },
  { key: 'jel',          issn: '0022-0515', journal: 'JEL',          journalFull: 'Journal of Economic Literature',                   abs: '4',  category: 'economics', schedule: 'When each issue is released' },
  { key: 'jep',          issn: '0895-3309', journal: 'JEP',          journalFull: 'Journal of Economic Perspectives',                 abs: '4',  category: 'economics', schedule: 'When each issue is released' },
  { key: 'jle',          issn: '0734-306X', journal: 'JLE',          journalFull: 'Journal of Labor Economics',                       abs: '4',  category: 'economics', schedule: 'As soon as a paper is posted as accepted', slowPrint: true },
  { key: 'jme',          issn: '0304-3932', journal: 'JME',          journalFull: 'Journal of Monetary Economics',                    abs: '4',  category: 'economics', schedule: 'Articles in press, as posted' },
  { key: 'restat',       issn: '0034-6535', journal: 'ReStat',       journalFull: 'Review of Economics and Statistics',               abs: '4',  category: 'economics', schedule: 'Accepted papers, in batches', slowPrint: true },
  { key: 'jcf',          issn: '0929-1199', journal: 'JCF',          journalFull: 'Journal of Corporate Finance',                     abs: '4',  category: 'finance',   schedule: 'Articles in press, as posted' },
  { key: 'jfi',          issn: '1042-9573', journal: 'JFI',          journalFull: 'Journal of Financial Intermediation',              abs: '4',  category: 'finance',   schedule: 'Articles in press, as posted' },
  { key: 'jfqa',         issn: '0022-1090', journal: 'JFQA',         journalFull: 'Journal of Financial and Quantitative Analysis',   abs: '4',  category: 'finance',   schedule: 'FirstView, as posted' },
  { key: 'jmcb',         issn: '0022-2879', journal: 'JMCB',         journalFull: 'Journal of Money, Credit and Banking',             abs: '4',  category: 'finance',   schedule: 'Early View, as posted', slowPrint: true },
  { key: 'rof',          issn: '1572-3097', journal: 'RF',           journalFull: 'Review of Finance',                                abs: '4',  category: 'finance',   schedule: 'Advance articles, as posted', slowPrint: true },
  { key: 'jde',          issn: '0304-3878', journal: 'JDE',          journalFull: 'Journal of Development Economics',                 abs: '3',  category: 'economics', schedule: 'Articles in press, as posted' },
];

const WORKING_PAPERS = [
  { key: 'nber',  journal: 'NBER',  journalFull: 'NBER Working Papers', abs: null, category: 'nber',  schedule: 'New papers every Monday (US time)' },
  { key: 'arxiv', journal: 'arXiv', journalFull: 'arXiv Economics',     abs: null, category: 'arxiv', schedule: 'Daily' },
];

module.exports = { JOURNALS, WORKING_PAPERS };
