export const STARTER_ARTICLE_QUIZZES = {
  'why-africa-poised-to-lead-web3': [
    {
      question: 'What primary real-world use case drives everyday digital asset adoption across Africa according to this briefing?',
      options: [
        'Fast stablecoin settlement, freelance pay, and hedging FX swings',
        'Short-term leveraged memecoin speculation on offshore retail apps',
        'Industrial hardware mining farms inside residential apartments',
        'Replacing accredited university degrees with unverified NFT art',
      ],
      correctIndex: 0,
      explanation: 'Remote talent and regional founders adopt stablecoins for instant cross-border settlement and FX protection.',
    },
    {
      question: 'Why do Sofe Node university chapters outperform one-off paid influencer blasts?',
      options: [
        'They restrict protocol products behind costly private invite links',
        'Leads run mentorship, wallet safety drills, and bounty reviews',
        'They exclude beginners from completing core foundation tracks',
        'They promise guaranteed monthly returns on token holdings',
      ],
      correctIndex: 1,
      explanation: 'Campus chapters pair foundational education with peer accountability and verifiable proof of work.',
    },
    {
      question: 'What should a beginner master before interacting with live DeFi protocols?',
      options: [
        'Following anonymous trading signals in private Discord groups',
        'Sharing wallet seed phrases with verified community moderators',
        'Wallet safety, seed protection, and network matching basics',
        'Sending full account balances without running test transfers',
      ],
      correctIndex: 2,
      explanation: 'Structured literacy protects beginners from phishing links and irreversible fund loss.',
    },
  ],
  'blockchain-basics-first-timer': [
    {
      question: 'Where do your cryptocurrency and stablecoin balances actually live?',
      options: [
        'Stored directly inside your phone physical SIM card memory',
        'Recorded publicly on the distributed blockchain ledger itself',
        'Saved inside your encrypted WhatsApp daily cloud backups',
        'Cached privately within your local web browser cookie history',
      ],
      correctIndex: 1,
      explanation: 'Your wallet only stores the cryptographic keys; balances live on the public ledger.',
    },
    {
      question: 'What happens if you send USDT on Solana to an Ethereum-only deposit address?',
      options: [
        'The protocol automatically bridges assets across chains for free',
        'The transfer reverts immediately with an instant bank wire refund',
        'Funds can be stuck or lost because the networks do not match',
        'Network gas charges convert automatically into staking rewards',
      ],
      correctIndex: 2,
      explanation: 'Sender and recipient blockchain networks must match identically on every transfer.',
    },
    {
      question: 'Why should self-custody wallets keep a small reserve of native gas tokens (ETH, SOL, BNB)?',
      options: [
        'To pay network transaction fees required by chain validators',
        'To unlock premium dark mode themes across mobile wallet apps',
        'To disable mandatory two-factor account login protection',
        'To collect automatic monthly interest from commercial banks',
      ],
      correctIndex: 0,
      explanation: 'Every on-chain transfer or approval pays gas in the underlying chain native asset.',
    },
  ],
  'how-to-land-remote-web3-job': [
    {
      question: 'Which approach gets remote Web3 hiring teams to respond fastest?',
      options: [
        'Sending identical generic PDF resumes to fifty job portals',
        'Posting daily greeting messages across large protocol chats',
        'Shipping a 30-day public trail of audits, PRs, and bounties',
        'Buying inflated follower counts on public Telegram channels',
      ],
      correctIndex: 2,
      explanation: 'Distributed Web3 teams prioritize visible public execution over generic resumes.',
    },
    {
      question: 'Beyond Solidity engineering, which roles hire actively across Web3 protocols?',
      options: [
        'DevRel, research, community ops, growth, and product design',
        'Traditional bank branch tellers handling paper checks daily',
        'Regional print couriers delivering physical account statements',
        'Legacy hardware ATM technicians repairing cash dispensers',
      ],
      correctIndex: 0,
      explanation: 'Over half of Web3 startup seats sit in growth, research, community ops, design, and DevRel.',
    },
    {
      question: 'What operational habit distinguishes top African remote applicants during async interviews?',
      options: [
        'Avoiding written documentation across shared team workspaces',
        'Clear async updates, blocker flags, and live deliverable links',
        'Insisting on daily in-person office standups in local hubs',
        'Hiding past accepted bounty work from prospective managers',
      ],
      correctIndex: 1,
      explanation: 'Remote protocols prize crisp async communication paired with measurable deliverables.',
    },
  ],
  'understanding-crypto-bounties': [
    {
      question: 'How do protocol bounties solve the classic graduate "experience paradox"?',
      options: [
        'Turning real ecosystem tasks into open, graded deliverables',
        'Requiring five years of prior executive Web3 leadership',
        'Issuing ungraded attendance flyers after short live talks',
        'Replacing public documentation with private invite chats',
      ],
      correctIndex: 0,
      explanation: 'Students build graded, sponsor-verified deliverables while still learning.',
    },
    {
      question: 'What should you always check before submitting a Google Doc, GitHub PR, or Figma link for a bounty?',
      options: [
        'That the shared file stays locked to private access only',
        'That links are public and criteria match line by line',
        'That drafts rely purely on unverified generic AI text',
        'That your submission includes wallet recovery phrases',
      ],
      correctIndex: 1,
      explanation: 'Inaccessible links and missed rubric checks are the top reasons strong work gets disqualified.',
    },
    {
      question: 'Why do global Web3 sponsors inspect past bounty submissions when recruiting fellowships?',
      options: [
        'They verify real execution quality under clear deadlines',
        'Bounty portals permanently hide every contributor handle',
        'Review panels select fellowship winners purely at random',
        'Protocol sponsors routinely ignore public builder output',
      ],
      correctIndex: 0,
      explanation: 'Accepted bounty submissions serve as tamper-evident portfolio proof of skill.',
    },
  ],
};

export function getQuizForArticle(post = {}) {
  const custom = Array.isArray(post?.quiz_questions)
    ? post.quiz_questions.filter(
        (q) => q && (q.question || q.questionText) && Array.isArray(q.options) && q.options.length >= 2 && Number.isInteger(q.correctIndex)
      )
    : [];
  if (custom.length >= 2) {
    return custom.map((q) => ({
      ...q,
      question: q.question || q.questionText,
    }));
  }

  if (post?.slug && STARTER_ARTICLE_QUIZZES[post.slug]) {
    return STARTER_ARTICLE_QUIZZES[post.slug];
  }

  return [
    {
      question: `What is the main focus of "${post?.title || 'this Sofe Node briefing'}"?`,
      options: [
        'Practical Web3 literacy, safety, and builder growth in Africa',
        'Guaranteed fixed daily returns from leveraged token trading',
        'Sharing private wallet recovery phrases inside public groups',
        'Ignoring network fees, chain mismatches, and contract audits',
      ],
      correctIndex: 0,
      explanation: 'Sofe Node publishes educational and research context designed for safe, informed Web3 builders.',
    },
    {
      question: 'Why does Sofe Node pair regional briefings with our "Sofe Node Perspective"?',
      options: [
        'To tie global updates to African builders and real FX rails',
        'To conceal original regulatory and primary data context',
        'To promote unverified clone sites and phishing campaigns',
        'To skip foundational definitions required by new learners',
      ],
      correctIndex: 0,
      explanation: 'Local context bridges global announcements with real builder and market utility in Africa.',
    },
    {
      question: 'Which practice protects your on-chain progress and wallet assets long term?',
      options: [
        'Offline seed storage, chain checks, and structured learning',
        'Approving unlimited spending limits on unknown contracts',
        'Saving screenshots of private keys inside shared albums',
        'Following unsolicited giveaway messages from strangers',
      ],
      correctIndex: 0,
      explanation: 'Consistent security hygiene keeps learners safe across protocols and chains.',
    },
  ];
}

export function stripQuizAnswers(questions = []) {
  return (Array.isArray(questions) ? questions : []).map((q, idx) => ({
    id: q.id || `inline_${idx + 1}`,
    questionText: q.questionText || q.question || '',
    options: Array.isArray(q.options) ? q.options : [],
    difficulty: q.difficulty || 'medium',
  }));
}

export async function getSanitizedInitialBlogQuiz(post, adminDb) {
  const slug = String(post?.slug || '').trim().toLowerCase();
  if (slug && adminDb) {
    try {
      const snap = await adminDb
        .collection('blog')
        .doc(slug)
        .collection('quizPool')
        .orderBy('order', 'asc')
        .limit(9)
        .get();
      if (!snap.empty) {
        const docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        return {
          poolSize: snap.size,
          questions: stripQuizAnswers(docs.slice(0, 3)),
        };
      }
    } catch (_) {}
  }
  const fallback = getQuizForArticle(post);
  return {
    poolSize: fallback.length,
    questions: stripQuizAnswers(fallback.slice(0, 3)),
  };
}
