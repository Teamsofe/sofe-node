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
