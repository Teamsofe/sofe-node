export const STARTER_ARTICLE_QUIZZES = {
  'why-africa-poised-to-lead-web3': [
    {
      question: 'What primary real-world use case drives everyday digital asset adoption across Africa according to this briefing?',
      options: [
        'Fast stablecoin settlement, freelance pay, and hedging FX friction',
        'Short-term leveraged memecoin speculation only',
        'Hardware mining farms in residential homes',
        'Replacing university degrees with NFT badges',
      ],
      correctIndex: 0,
      explanation: 'Remote talent and regional founders adopt stablecoins for instant cross-border settlement and FX protection.',
    },
    {
      question: 'Why do Sofe Node university chapters outperform one-off paid influencer blasts?',
      options: [
        'They hide protocol products behind private invite links',
        'Student leads run structured mentorship, wallet security training, and bounty verification',
        'They ban all beginners from learning foundations',
        'They guarantee fixed investment profits',
      ],
      correctIndex: 1,
      explanation: 'Campus chapters pair foundational education with peer accountability and verifiable proof of work.',
    },
    {
      question: 'What should a beginner master before interacting with live DeFi protocols?',
      options: [
        'Anonymous Discord signal channels',
        'Sharing seed phrases with community moderators',
        'Wallet safety, seed phrase protection, and network matching foundations',
        'Sending large transfers without test transactions',
      ],
      correctIndex: 2,
      explanation: 'Structured literacy protects beginners from phishing links and irreversible fund loss.',
    },
  ],
  'blockchain-basics-first-timer': [
    {
      question: 'Where do your cryptocurrency and stablecoin balances actually live?',
      options: [
        'Inside your phone internal SIM storage',
        'Recorded publicly on the blockchain ledger itself',
        'Inside your WhatsApp cloud backup',
        'On your browser cookie history',
      ],
      correctIndex: 1,
      explanation: 'Your wallet only stores the cryptographic keys; balances live on the public ledger.',
    },
    {
      question: 'What happens if you send USDT on Solana to an Ethereum-only deposit address?',
      options: [
        'The protocol automatically bridges it for free',
        'The transaction fails cleanly with an instant bank refund',
        'Funds can be lost or stuck due to a mismatched blockchain network',
        'Gas fees double into rewards',
      ],
      correctIndex: 2,
      explanation: 'Sender and recipient blockchain networks must match identically on every transfer.',
    },
    {
      question: 'Why should self-custody wallets keep a small reserve of native gas tokens (ETH, SOL, BNB)?',
      options: [
        'To cover network transaction fees required by validators',
        'To unlock dark mode settings',
        'To disable two-factor authentication',
        'To collect bank wire interest',
      ],
      correctIndex: 0,
      explanation: 'Every on-chain transfer or approval pays gas in the underlying chain native asset.',
    },
  ],
  'how-to-land-remote-web3-job': [
    {
      question: 'Which approach gets remote Web3 hiring teams to respond fastest?',
      options: [
        'Sending identical PDF resumes to fifty portals',
        'Posting only generic "GM" messages daily',
        'Shipping a 30-day public proof-of-work trail (audits, PRs, UX teardowns, bounties)',
        'Buying paid Telegram followers',
      ],
      correctIndex: 2,
      explanation: 'Distributed Web3 teams prioritize visible public execution over generic resumes.',
    },
    {
      question: 'Beyond Solidity engineering, which roles hire actively across Web3 protocols?',
      options: [
        'Developer Relations, Research, Community Ops, Growth, and Product Design',
        'Legacy branch tellers only',
        'Non-digital print couriers',
        'Hardware ATM technicians only',
      ],
      correctIndex: 0,
      explanation: 'Over half of Web3 startup seats sit in growth, research, community ops, design, and DevRel.',
    },
    {
      question: 'What operational habit distinguishes top African remote applicants during async interviews?',
      options: [
        'Refusing to document progress',
        'Clear async writing, proactive blocker updates, and verifiable deliverable links',
        'Requiring daily in-person meetings',
        'Hiding past bounty work',
      ],
      correctIndex: 1,
      explanation: 'Remote protocols prize crisp async communication paired with measurable deliverables.',
    },
  ],
  'understanding-crypto-bounties': [
    {
      question: 'How do protocol bounties solve the classic graduate "experience paradox"?',
      options: [
        'By converting real ecosystem tasks into open, merit-based deliverables with verifiable receipts',
        'By requiring five years of executive work first',
        'By issuing ungraded attendance flyers',
        'By replacing documentation with secret chats',
      ],
      correctIndex: 0,
      explanation: 'Students build graded, sponsor-verified deliverables while still learning.',
    },
    {
      question: 'What should you always check before submitting a Google Doc, GitHub PR, or Figma link for a bounty?',
      options: [
        'That the link is set to private access only',
        'That reviewer view permissions are public and acceptance criteria are verified line by line',
        'That you paste unverified copy-paste AI fluff',
        'That you share your wallet recovery phrase',
      ],
      correctIndex: 1,
      explanation: 'Inaccessible links and missed rubric checks are the top reasons strong work gets disqualified.',
    },
    {
      question: 'Why do global Web3 sponsors inspect past bounty submissions when recruiting fellowships?',
      options: [
        'They demonstrate real execution quality under clear deadlines',
        'Bounty portals hide contributor names',
        'Judges pick winners purely at random',
        'Sponsors ignore developer work',
      ],
      correctIndex: 0,
      explanation: 'Accepted bounty submissions serve as tamper-evident portfolio proof of skill.',
    },
  ],
};

export function getQuizForArticle(post = {}) {
  const custom = Array.isArray(post?.quiz_questions)
    ? post.quiz_questions.filter(
        (q) => q && q.question && Array.isArray(q.options) && q.options.length >= 2 && Number.isInteger(q.correctIndex)
      )
    : [];
  if (custom.length >= 2) return custom;

  if (post?.slug && STARTER_ARTICLE_QUIZZES[post.slug]) {
    return STARTER_ARTICLE_QUIZZES[post.slug];
  }

  return [
    {
      question: `What is the main focus of "${post?.title || 'this Sofe Node briefing'}"?`,
      options: [
        post?.excerpt || 'Practical Web3 literacy, builder safety, and ecosystem growth across Africa',
        'Guaranteed fixed daily speculative returns',
        'Sharing private wallet recovery phrases online',
        'Ignoring network fees and security audits',
      ],
      correctIndex: 0,
      explanation: 'Sofe Node publishes educational and research context designed for safe, informed Web3 builders.',
    },
    {
      question: 'Why does Sofe Node pair regional briefings with our "Sofe Node Perspective"?',
      options: [
        'To connect global crypto developments to African builders, FX rails, and practical security habits',
        'To hide primary source attribution',
        'To promote unverified clone websites',
        'To skip beginner explanations',
      ],
      correctIndex: 0,
      explanation: 'Local context bridges global announcements with real builder and market utility in Africa.',
    },
    {
      question: 'Which practice protects your on-chain progress and wallet assets long term?',
      options: [
        'Offline recovery-phrase storage, network verification, and continuous education via Academy tracks',
        'Approving unlimited unknown contracts',
        'Saving screenshots of private keys in public albums',
        'Trusting unsolicited giveaway DMs',
      ],
      correctIndex: 0,
      explanation: 'Consistent security hygiene keeps learners safe across protocols and chains.',
    },
  ];
}

export const STARTER_GLOSSARY = [
  {
    id: 'stablecoin',
    slug: 'stablecoin',
    word: 'Stablecoin',
    category: 'Payments & FX',
    short_definition: 'A cryptocurrency engineered to track the value of a stable reference asset, typically 1 US Dollar (such as USDC or USDT).',
    deep_explanation: 'Unlike Bitcoin or Ether, whose prices fluctuate daily, fiat-backed stablecoins maintain reserves in cash equivalents so businesses and freelancers can send digital dollars globally in seconds without wild price swings.',
    african_example: 'A Lagos-based product designer invoices a client in London for 1,200 USDC on Base, receiving value in under 5 seconds and converting only what she needs into Naira for monthly expenses.',
    related_url: '/blog/why-africa-poised-to-lead-web3',
    scheduled_date: '2026-12-27',
    status: 'published',
  },
  {
    id: 'seed-phrase',
    slug: 'seed-phrase',
    word: 'Seed Phrase (Recovery Phrase)',
    category: 'Wallet Security',
    short_definition: 'An ordered list of 12 or 24 English words generated by your wallet that restores full cryptographic control over all funds and accounts inside it.',
    deep_explanation: 'Under the BIP-39 standard, those words encode the master entropy deriving every private key inside a hierarchical deterministic (HD) wallet. Anyone who sees those words controls the wallet permanently across the internet.',
    african_example: 'Chinedu writes his 12 words in ink on two waterproof paper copies stored safely offline—never screenshotting them—so losing his phone on campus never costs him his saved USDC.',
    related_url: '/blog/blockchain-basics-first-timer',
    scheduled_date: '2026-12-28',
    status: 'published',
  },
  {
    id: 'gas-fee',
    slug: 'gas-fee',
    word: 'Gas Fee',
    category: 'Network Mechanics',
    short_definition: 'A small transaction fee paid in a blockchain’s native coin (such as ETH, SOL, or BNB) to compensate validators for securing and processing an action.',
    deep_explanation: 'Because public blockchains cannot let spam flood global nodes for free, computation and state storage consume metered "gas." Modern Layer-2 rollups compress batches so typical transfer fees drop below a cent.',
    african_example: 'Before withdrawing 200 USDT from an Ethereum Layer-2 wallet, Amaka keeps $2 worth of ETH on that exact network so her transfer executes smoothly without stalling.',
    related_url: '/blog/blockchain-basics-first-timer',
    scheduled_date: '2026-12-29',
    status: 'published',
  },
  {
    id: 'layer-2-rollup',
    slug: 'layer-2-rollup',
    word: 'Layer-2 Rollup',
    category: 'Infrastructure',
    short_definition: 'A secondary scaling network built on top of Ethereum that bundles hundreds of user transactions together for near-instant, ultra-low-cost settlement.',
    deep_explanation: 'Optimistic and Zero-Knowledge (ZK) rollups inherit Ethereum Mainnet security guarantees while moving routine execution off the congested base layer—making everyday payments, micro-bounties, and student credentials economically practical.',
    african_example: 'A Sofe Node campus bounty cohort distributes $15 micro-grants to 60 students across Nigeria on Base for less than $0.30 in total batch fees instead of paying $5 per L1 transfer.',
    related_url: '/courses/foundation',
    scheduled_date: '2026-12-30',
    status: 'published',
  },
  {
    id: 'smart-contract',
    slug: 'smart-contract',
    word: 'Smart Contract',
    category: 'Protocols & Code',
    short_definition: 'Deterministic program code deployed onto a blockchain that executes pre-agreed rules automatically whenever specified conditions are met.',
    deep_explanation: 'Once verified and deployed to an on-chain address, smart contracts cannot arbitrarily change rules mid-flight unless explicit governance upgrades exist—allowing strangers worldwide to interact transparently without middlemen.',
    african_example: 'An open-source hackathon escrow smart contract automatically releases USDC prize payouts to verified GitHub winners as soon as multi-sig judges sign off.',
    related_url: '/courses/smart-contract-development',
    scheduled_date: '2026-12-31',
    status: 'published',
  },
  {
    id: 'non-custodial-wallet',
    slug: 'non-custodial-wallet',
    word: 'Non-Custodial (Self-Custody) Wallet',
    category: 'Wallet Security',
    short_definition: 'A wallet where you alone hold the private keys and recovery phrase, meaning no exchange or platform can freeze your funds unilaterally.',
    deep_explanation: 'Unlike centralized exchange accounts where you hold an IOU balance subject to withdrawal halts, self-custody places direct cryptographic ownership—and full backup responsibility—into your hands.',
    african_example: 'After buying USDC on a regulated platform, Tobi moves long-term savings into a non-custodial wallet while keeping a small hot wallet strictly for daily testing.',
    related_url: '/academy',
    scheduled_date: '2027-01-01',
    status: 'published',
  },
  {
    id: 'token-approval',
    slug: 'token-approval',
    word: 'Token Approval (Allowance)',
    category: 'Wallet Security',
    short_definition: 'An on-chain permission granting a specific smart contract the right to spend up to a defined limit of a token (like USDC) from your wallet.',
    deep_explanation: 'ERC-20 tokens require an approve step before decentralized apps can swap or stake them. Malicious phishing sites disguise unlimited approval popups so attackers can drain tokens later even without touching your seed phrase.',
    african_example: 'Whenever Ada swaps stablecoins on a DEX, she sets a custom exact spending allowance rather than signing an "Unlimited" permission.',
    related_url: '/blog/blockchain-basics-first-timer',
    scheduled_date: '2027-01-02',
    status: 'published',
  },
  {
    id: 'proof-of-work-portfolio',
    slug: 'proof-of-work-portfolio',
    word: 'On-Chain Proof of Work (Talent)',
    category: 'Web3 Careers',
    short_definition: 'Public, verifiable receipts of real shipped tasks—bounties, commits, UX audits, or certifications—used by remote Web3 employers to evaluate talent.',
    deep_explanation: 'Instead of trusting unverified CV claims, ecosystem recruiters inspect merged GitHub PRs, live dashboards, research threads, and cryptographic certificates linking skills directly to measurable outcomes.',
    african_example: 'Within 60 days of completing Sofe Node bounties and publishing protocol teardowns, Kunle lands a remote Developer Relations internship without leaving Enugu.',
    related_url: '/blog/how-to-land-remote-web3-job',
    scheduled_date: '2027-01-03',
    status: 'published',
  },
];

export const NEWSLETTER_SEGMENTS = [
  { id: 'daily_market_pulse', label: 'Daily Market Pulse', desc: 'Morning Web3 headlines + Sofe Node local perspective' },
  { id: 'africa_policy', label: 'Pan-African Policy', desc: 'Stablecoin regulations, CBN/SEC updates & sandboxes' },
  { id: 'builder_briefs', label: 'Builder Technical Briefs', desc: 'New bounties, dev guides & career fellowships' },
];

export function getWatTodayDate() {
  const now = new Date();
  const wat = new Date(now.getTime() + 60 * 60 * 1000);
  return wat.toISOString().slice(0, 10);
}

export function selectTodaysWord(terms = []) {
  const pool = terms.length ? terms : STARTER_GLOSSARY;
  const today = getWatTodayDate();
  const exact = pool.find((t) => t.scheduled_date === today);
  if (exact) return exact;
  // Deterministic day rotation fallback if no date explicitly scheduled for today
  const daySeed = Math.floor((Date.now() + 60 * 60 * 1000) / (24 * 60 * 60 * 1000));
  return pool[daySeed % pool.length] || STARTER_GLOSSARY[0];
}
