import { countEditorialWords, normalizeEditorialImageUrl, stripHtmlToText } from './sanitizeHtml.js';

export const MIN_EDITORIAL_WORDS = 600;

export const ARTICLE_FORMATS = {
  daily_brief: { label: 'Daily 24h Brief', color: '#F59E0B', bg: 'rgba(245,158,11,0.14)', border: 'rgba(245,158,11,0.35)' },
  breaking_news: { label: 'Breaking News', color: '#EF4444', bg: 'rgba(239,68,68,0.14)', border: 'rgba(239,68,68,0.35)' },
  deep_dive: { label: 'Analytical Deep Dive', color: '#5B8CFF', bg: 'rgba(20,40,255,0.14)', border: 'rgba(20,40,255,0.35)' },
  beginner_primer: { label: 'Beginner Primer', color: '#10B981', bg: 'rgba(16,185,129,0.14)', border: 'rgba(16,185,129,0.35)' },
  market_analysis: { label: 'Market Analysis', color: '#06B6D4', bg: 'rgba(6,182,212,0.14)', border: 'rgba(6,182,212,0.35)' },
  opinion: { label: 'Opinion & Perspective', color: '#A78BFA', bg: 'rgba(167,139,250,0.14)', border: 'rgba(167,139,250,0.35)' },
  sponsored: { label: 'Sponsored Disclosure', color: '#FF8A00', bg: 'rgba(255,138,0,0.14)', border: 'rgba(255,138,0,0.35)' },
};

export const BLOG_CATEGORIES = [
  { id: 'all', label: 'All', shortLabel: 'All', icon: 'fa-solid fa-layer-group' },
  { id: 'news', label: 'News', shortLabel: 'News', icon: 'fa-solid fa-newspaper' },
  { id: 'africa', label: 'African Focus', shortLabel: 'Africa', icon: 'fa-solid fa-earth-africa' },
  { id: 'education', label: 'Education', shortLabel: 'Education', icon: 'fa-solid fa-graduation-cap' },
  { id: 'career', label: 'Career & Jobs', shortLabel: 'Careers', icon: 'fa-solid fa-briefcase' },
  { id: 'research', label: 'Research', shortLabel: 'Research', icon: 'fa-solid fa-microscope' },
  { id: 'featured', label: 'Featured', shortLabel: 'Featured', icon: 'fa-solid fa-star' },
];

export const MOBILE_BLOG_MAIN_TABS = BLOG_CATEGORIES.filter((c) => c.id !== 'all');

const CATEGORY_LABELS = {
  all: 'All',
  news: 'News',
  africa: 'African Focus',
  education: 'Education',
  career: 'Career & Jobs',
  research: 'Research',
  featured: 'Featured',
  announcements: 'Announcements',
  // Legacy backwards-compatible mappings for existing Firestore posts
  web3: 'News',
  policy: 'News',
  defi: 'Research',
};

export function getCategoryLabel(categoryId = '') {
  const key = String(categoryId || '').trim().toLowerCase();
  if (!key) return 'News';
  return CATEGORY_LABELS[key] || (key.charAt(0).toUpperCase() + key.slice(1));
}

export function matchesBlogCategory(post = {}, activeCat = 'all', heroSlug = '') {
  const target = String(activeCat || 'all').trim().toLowerCase();
  const cat = String(post.category || '').trim().toLowerCase();
  const fmt = String(post.format || '').trim().toLowerCase();
  if (!target || target === 'all') return true;
  if (target === 'featured') {
    return Boolean(post.is_featured || (heroSlug && post.slug === heroSlug));
  }
  if (target === 'news') {
    return ['news', 'web3', 'policy'].includes(cat) || ['daily_brief', 'breaking_news'].includes(fmt);
  }
  if (target === 'africa') {
    return cat === 'africa';
  }
  if (target === 'education') {
    return cat === 'education' || fmt === 'beginner_primer';
  }
  if (target === 'career') {
    return cat === 'career';
  }
  if (target === 'research') {
    return ['research', 'defi'].includes(cat) || ['deep_dive', 'market_analysis'].includes(fmt);
  }
  if (target === 'announcements') {
    return cat === 'announcements';
  }
  return cat === target;
}

export const DEFAULT_AUTHORS = {
  'chidi-nwosu': {
    id: 'chidi-nwosu',
    name: 'Chidi Nwosu',
    role: 'Research Lead, African Web3 Markets',
    bio: 'Covers African stablecoin corridors, youth developer adoption, and protocol GTM distribution across Nigeria, Kenya, and Ghana.',
    x_handle: 'sofenode',
    disclosure: 'No personal token holdings in projects profiled; editorial independence follows Sofe Node Editorial Guidelines.',
  },
  'amaka-obi': {
    id: 'amaka-obi',
    name: 'Amaka Obi',
    role: 'Curriculum Director, Sofe Node Academy',
    bio: 'Designs beginner-safe blockchain foundations, wallet security drills, and on-chain verification tracks for African university nodes.',
    x_handle: 'sofenode',
    disclosure: 'Curriculum author at Sofe Node; zero sponsored placement inside beginner educational primers.',
  },
  'tobi-alabi': {
    id: 'tobi-alabi',
    name: 'Tobi Alabi',
    role: 'Talent & Ecosystem Strategist',
    bio: 'Advises blockchain founders and African builders on verifiable proof-of-work portfolios, protocol bounties, and remote Web3 hiring.',
    x_handle: 'sofenode',
    disclosure: 'Monitors protocol bounty cohorts at Sofe Node; all commercial partner articles carry explicit disclosures.',
  },
  'sofe-research': {
    id: 'sofe-research',
    name: 'Sofe Research',
    role: 'Sofe Node Editorial & Intelligence Desk',
    bio: 'Investigative research collective combining on-chain data, campus activation telemetry, and regional regulatory intelligence.',
    x_handle: 'sofenode',
    disclosure: 'Institutional desk of Sofe Group; updates and factual corrections are logged transparently on each brief.',
  },
};

export function slugifyPost(value = '') {
  return String(value || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 90);
}

export function evaluateSeoReadiness(post = {}) {
  const title = String(post.title || '').trim();
  const excerpt = String(post.excerpt || post.snippet || '').trim();
  const slug = slugifyPost(post.slug || title);
  const html = String(post.contentHtml || post.content || '');
  const wordCount = countEditorialWords(html);
  const hasInternalLink = /href=["']\/(?:courses|academy|bounties|blog|cbie|bce|about|editorial-guidelines|glossary|for-ecosystems)/i.test(html);
  const imgs = [...html.matchAll(/<img\b[^>]*>/gi)].map((m) => m[0]);
  const missingAlt = imgs.some((tag) => !/\balt=["'][^"']+["']/i.test(tag));
  const coverUrl = String(post.cover_image_url || '').trim();
  const hasCoverAlt = !coverUrl || Boolean(String(post.cover_alt || '').trim());
  const isAnnouncement = post.category === 'announcements';
  const minWords = isAnnouncement ? 40 : MIN_EDITORIAL_WORDS;
  const minExcerpt = isAnnouncement ? 20 : 50;

  const checks = [
    { id: 'title', label: 'Headline length (15–110 chars)', passed: title.length >= 15 && title.length <= 110 },
    { id: 'slug', label: 'Clean URL slug present', passed: slug.length >= 4 },
    { id: 'excerpt', label: `Meta description / excerpt (${minExcerpt}–200 chars)`, passed: excerpt.length >= minExcerpt && excerpt.length <= 200 },
    { id: 'words', label: `Editorial depth (>= ${minWords} words; current: ${wordCount})`, passed: wordCount >= minWords },
    { id: 'internal_links', label: 'Internal cross-link to Sofe Node Academy/Blog/Bounties', passed: isAnnouncement || hasInternalLink },
    { id: 'alt_text', label: 'All images & cover have descriptive alt text', passed: !missingAlt && hasCoverAlt },
  ];

  return {
    passed: checks.every((c) => c.passed),
    wordCount,
    readTime: `${Math.max(1, Math.ceil(wordCount / 210))} min read`,
    slug,
    checks,
  };
}

export const STARTER_POSTS = [
  {
    id: 'why-africa-poised-to-lead-web3',
    slug: 'why-africa-poised-to-lead-web3',
    title: 'Why Africa Is Poised to Lead the Next Wave of Web3 Adoption',
    excerpt: 'With 1.4B people, mobile-first commerce, and urgent cross-border settlement needs, Africa is turning blockchain from speculation into daily utility.',
    category: 'africa',
    format: 'deep_dive',
    tags: ['Africa Web3', 'Stablecoins', 'Campus Nodes'],
    author: 'Chidi Nwosu',
    author_id: 'chidi-nwosu',
    cover_image_url: '/images/Events/busha-campus-activation.jpg',
    cover_alt: 'African Web3 builders and community members collaborating at a Sofe Node session',
    published_at: '2026-03-18T09:00:00.000Z',
    updated_at: '2026-12-20T10:00:00.000Z',
    status: 'published',
    is_featured: true,
    read_time: '4 min read',
    sofe_perspective: 'Across Sofe Node university chapters in Nigeria, adoption never stalls from lack of interest—it stalls when education skips wallet safety, local FX rails, and verifiable practical bounties.',
    contentHtml: `
      <p>Global blockchain narratives frequently begin with institutional spot ETFs, speculative memecoin rallies, or abstract governance debates among Venture Capital funds. Across Africa, however, digital asset adoption follows a much more grounded and practical trajectory: real-time settlement speed, inflation hedging, borderless freelance invoicing, and transparent community coordination. With a continent-wide population exceeding 1.4 billion, a median age near 19, and mobile-first internet expansion outpacing physical bank branches, young Africans are building utility-driven Web3 workflows rather than waiting for legacy financial rails to catch up.</p>
      <h2>Utility First: Remittances, Freelance Pay, and Dollar Stability</h2>
      <p>In cities such as Lagos, Nairobi, Accra, Kigali, and Enugu, remote software developers, product designers, video editors, and community managers routinely lose three to seven business days waiting on correspondent bank wires alongside steep FX conversion spreads when billing international employers. Dollar-denominated stablecoins such as USDC and USDT settle peer-to-peer in seconds for fractions of a cent, allowing remote professionals to protect hard-earned income against local currency volatility while converting to local Naira, Shillings, or Cedis smoothly whenever living expenses arise.</p>
      <p>Small import merchants and regional B2B suppliers are experiencing similar friction drops. Instead of freezing working capital inside multi-week letters of credit, digitally literate founders increasingly compare compliant cross-border settlement options against traditional rails. Yet raw payment speed alone never creates sustainable digital ecosystems. Whenever first-time adopters jump directly into public wallets without structured security training, phishing links, fake airdrop sites, and poorly understood token approvals quickly erode public confidence across entire university campuses.</p>
      <h2>Why University Node Networks Matter More Than Paid Impressions</h2>
      <p>International protocols entering African markets often spend sizable marketing budgets on short-lived social influencer campaigns that generate clicks without active builders or long-term retention. Campus-anchored distribution models work differently. Through Sofe Node university chapters, vetted student leads facilitate recurring physical workshops, mentor newcomers inside structured cohorts, and help learners practice verifiable on-chain transactions safely inside peer-supported study groups.</p>
      <p>Rather than treating students as passive audience numbers, campus nodes establish structured talent pipelines. Learners start with core concepts in <a href="/courses/foundation">the Blockchain &amp; Cryptocurrency Foundation track</a>, test real protocol tooling responsibly, document research takeaways publicly, and graduate into paid <a href="/bounties">protocol bounties</a> or ecosystem internships backed by measurable on-chain proof of work.</p>
      <h2>Infrastructure Over Hype: Retention Through Education &amp; Accountability</h2>
      <p>Another defining shift heading into 2027 is the demand for transparent credibility. Global Web3 sponsors increasingly audit real learner completion rates, code commits, community activations, and regional developer growth rather than vanity Telegram group headcounts. Platforms that unite rigorous curricula, daily industry literacy briefings, anti-fraud guardrails, and verifiable on-chain certification create durable value both for African talent and global ecosystems seeking genuine adoption.</p>
      <h2>The Sofe Node Perspective: Building Owned Distribution</h2>
      <p>Projects that treat African youth merely as temporary promotional traffic misunderstand the region&apos;s compounding demographic advantage. Across West and East Africa, mobile-native developers and analytical operators already navigate complex FX constraints and low-bandwidth realities better than most teams worldwide. As clearer digital-asset frameworks emerge across African regulators and fintech sandboxes, protocols that invest early in practical education, honest journalism, and structured campus mentorship will earn long-term builder loyalty.</p>
      <p>Inside campus study groups from Enugu and Nsukka to Benin City and Lagos, learners consistently ask the same practical questions: which Layer-2 chains offer low predictable transaction fees, how verifiable credentials convert into remote developer fellowships, and how teams can distinguish genuine decentralized infrastructure from short-lived promotional hype. Answering those questions transparently—backed by tested documentation, live mentoring, and structured assessments—transforms curious readers into knowledgeable contributors who stay engaged across multiple market cycles.</p>
      <p>If you are starting from scratch or sharpening technical mastery, explore the <a href="/academy">Sofe Node Academy catalog</a>, read our <a href="/editorial-guidelines">editorial verification standards</a>, or browse live ecosystem opportunities directly from your Sofian portal.</p>
    `,
    corrections: [],
  },
  {
    id: 'blockchain-basics-first-timer',
    slug: 'blockchain-basics-first-timer',
    title: 'Blockchain Basics: What Every First-Timer in Nigeria Needs to Know',
    excerpt: 'Starting your Web3 journey can feel overwhelming. Learn wallets, seed phrases, gas fees, stablecoins, and scam prevention before making your first transaction.',
    category: 'education',
    format: 'beginner_primer',
    tags: ['Beginners', 'Security', 'Wallets'],
    author: 'Amaka Obi',
    author_id: 'amaka-obi',
    cover_image_url: '',
    cover_alt: 'Blockchain wallet security essentials for first-time learners',
    published_at: '2026-03-14T09:00:00.000Z',
    updated_at: '2026-12-18T12:00:00.000Z',
    status: 'published',
    is_featured: false,
    read_time: '4 min read',
    sofe_perspective: 'Almost every beginner fund loss happens in the first 14 days when learners skip seed-phrase hygiene and confuse network fees across Layer-1 and Layer-2 chains.',
    contentHtml: `
      <p>Hearing experienced Web3 practitioners debate gas limits, seed phrases, Layer-2 rollups, smart-contract approvals, and decentralized liquidity pools can make blockchain technology feel needlessly intimidating. Yet once you strip away marketing buzzwords, every public blockchain operates like a transparent shared ledger maintained by thousands of independent computers worldwide instead of a single private bank database. Mastering five core mental models protects you from almost every rookie error.</p>
      <h2>1. Your Wallet Software Does Not Hold Coins Inside Your Phone</h2>
      <p>One of the most common misconceptions among beginners in Nigeria is believing that crypto balances are saved locally inside a mobile phone like downloaded music files. In truth, every token balance is recorded publicly on the blockchain ledger itself. Your wallet software simply guards the private cryptographic key—typically represented as a 12- or 24-word Secret Recovery Phrase—that mathematically proves ownership and authorizes outgoing transactions from your wallet address.</p>
      <p>Because anyone who holds those recovery words controls all funds linked to that address permanently, write your phrase cleanly onto paper stored offline away from cameras, never save plain screenshots inside cloud galleries, and internalize the strictest rule taught across our <a href="/courses/foundation">Foundation program</a>: no genuine Sofe Node mentor, exchange support agent, or blockchain administrator will ever request your seed phrase for any reason.</p>
      <h2>2. Always Match Both the Asset and the Blockchain Network</h2>
      <p>Popular digital dollars such as USDC and USDT circulate simultaneously on multiple separate blockchains including Ethereum Mainnet, Base, Arbitrum, Polygon, Solana, and Tron. Although the ticker name looks identical inside an interface, a transfer sent on Solana cannot automatically land inside an Ethereum-only deposit channel. Before confirming any deposit or withdrawal, double-check that the sender network and receiver network match identically—and always run a tiny test transfer when moving meaningful amounts for the first time.</p>
      <h2>3. Keep a Small Native Gas Reserve for Network Fees</h2>
      <p>Every on-chain action—swapping assets, bridging tokens, registering a domain name, or claiming a verified certificate—requires paying a small computational fee called "gas" to network validators. Crucially, gas is paid in the chain&apos;s native token rather than in stablecoins: ETH on Ethereum, Base, or Arbitrum; SOL on Solana; BNB on BNB Smart Chain; and POL on Polygon. Keeping two or three dollars of native gas in self-custody wallets prevents your stablecoins from becoming temporarily stranded when you need to move them urgently.</p>
      <h2>4. Inspect Token Approvals and Avoid Too-Good-To-Be-True Yields</h2>
      <p>Whenever you connect a wallet to a decentralized application, pause and read what permission signature is actually requested. Signing blind "unlimited token approval" popups on lookalike clone websites is how scammers drain beginner wallets without ever touching a recovery phrase. Always bookmark verified project URLs, maintain separate "vault" and "testing" wallets, and verify unfamiliar smart contracts calmly before clicking confirm.</p>
      <h2>5. Double-Check Wallet Addresses and Use Human-Readable Verification Habits</h2>
      <p>Address-poisoning attacks trick rushed senders into copying lookalike wallet addresses from recent transaction histories where the first four and last four characters match a genuine recipient while the middle thirty characters belong to an attacker. Always compare the complete address character by character—especially the middle digits—before sending funds, save trusted addresses inside an explicit local address book, and never blindly copy addresses from unsolicited block-explorer transfers.</p>
      <h2>6. Build Structured Literacy Before Risking Capital</h2>
      <p>Sustainable careers and smart participation in Web3 rarely come from chasing overnight signal groups. Start safely with free public testnets to practice sending transactions without risking Naira or stablecoins, read primary protocol documentation carefully, complete structured step-by-step tracks inside <a href="/academy">Sofe Node Academy</a>, review our <a href="/editorial-guidelines">editorial research principles</a>, and build verifiable skills on <a href="/bounties">curated community bounties</a> where learning pays real dividends while protecting your personal savings from avoidable beginner errors.</p>
    `,
    corrections: [],
  },
  {
    id: 'how-to-land-remote-web3-job',
    slug: 'how-to-land-remote-web3-job',
    title: 'How to Land a Remote Web3 Job from Africa in 2026',
    excerpt: 'Protocol teams hire globally based on verifiable output rather than geography. Follow this practical playbook for technical and non-technical Web3 roles.',
    category: 'career',
    format: 'market_analysis',
    tags: ['Careers', 'Remote Work', 'Proof of Work'],
    author: 'Tobi Alabi',
    author_id: 'tobi-alabi',
    cover_image_url: '',
    cover_alt: 'Remote Web3 career strategy guide for African builders and operators',
    published_at: '2026-03-10T09:00:00.000Z',
    updated_at: '2026-12-15T09:30:00.000Z',
    status: 'published',
    is_featured: false,
    read_time: '4 min read',
    sofe_perspective: 'Recruiters ignore generic "Web3 enthusiast" bios. Public campaign breakdowns, governance summaries, GitHub commits, and verified bounty deliverables win interviews every week.',
    contentHtml: `
      <p>While legacy corporate hiring frequently bottlenecks around physical relocation, visa sponsorship, and rigid degree filters, decentralized Web3 organizations operate globally and remote-first from day one. Whether a protocol foundation incorporates in Switzerland, Singapore, Dubai, or San Francisco, core teams routinely collaborate asynchronously across Discord, GitHub, Notion, and Linear—judging applicants primarily on public competence and execution consistency rather than postal codes.</p>
      <h2>More Than Coding: High-Demand Non-Technical &amp; Hybrid Roles</h2>
      <p>Solidity security auditors, Rust protocol engineers, and full-stack TypeScript developers remain heavily recruited, yet well over half of open roles across funded Web3 startups sit in non-engineering functions. Ecosystem teams urgently hire Developer Relations Advocates, Community Operations Leads, Content Strategists, On-Chain Research Analysts, Product Designers, Partnership Coordinators, and Campus Growth Managers.</p>
      <p>African operators bring genuine competitive strengths to these positions. Because daily users across Nigeria, Kenya, and Ghana navigate mobile bandwidth constraints, volatile local FX markets, and fragmented wallet onboarding constantly, regional builders spot product UX friction that engineers sitting inside high-income broadband hubs routinely miss.</p>
      <h2>Build a Visible 30-Day Proof-of-Work Trail</h2>
      <p>Sending identical PDF resumes to fifty job boards almost never works in Web3 hiring. Instead, treat your social profiles and repositories like an interactive portfolio over a focused 30-day sprint:</p>
      <ul>
        <li>Pick three active protocols or infrastructure teams whose products genuinely solve real problems, test their live applications thoroughly, and write structured UX teardown threads explaining clear onboarding improvements.</li>
        <li>Participate constructively inside governance discussions, community calls, and structured modules via <a href="/academy">Sofe Node tracks</a> rather than leaving generic "GM" spam comments.</li>
        <li>Complete scoped deliverables on the <a href="/bounties">Sofe Node Bounties board</a> so hiring managers can audit real graded outputs shipped under real deadlines.</li>
        <li>Document technical learnings openly through clear step-by-step tutorials, short product demo videos, or open-source GitHub repositories tailored to developer newcomers.</li>
      </ul>
      <h2>Package Credibility for Global Async Interviews</h2>
      <p>Before pitching a founding team, tighten three operational habits global remote managers test immediately: clear concise async writing, proactive communication around blockers, and verifiable proof of work. Pin your best research report, open-source Pull Request, or verified <a href="/cbie">Sofe Node CBIE certification</a> directly at the top of your public profile and LinkedIn header. When reaching out to a team lead or ecosystem coordinator, lead with one concrete observation or prototype you already built for their product—turning a cold application into an instant high-trust conversation.</p>
      <h2>Structuring Your Weekly Outreach &amp; Compensation Benchmarks</h2>
      <p>Approach remote applications with clear discipline rather than random direct messaging. Maintain a clean tracking sheet of ten target teams aligned with your actual skills—whether community operations, technical documentation, smart-contract auditing, or partner research—and publish one thoughtful piece of public work per week tagging relevant product improvements honestly. Always verify contractor agreements carefully, clarify whether monthly retainers pay in USDC/USDT on an agreed Layer-2 network or fiat transfer, and factor transparent record-keeping into your personal operations from month one.</p>
      <p>When preparing interviews with distributed protocol leads across Europe, Asia, or North America, keep a structured Notion or GitHub link index listing your shipped work by impact: number of active testers onboarded, pull requests merged, community tutorials completed, or concrete conversion bottlenecks solved. Quantified operational clarity separates prepared builders from dozens of vague applicants within five seconds, while clear technical writing proves you can collaborate across time zones reliably without daily micromanagement, slow handoffs, or constant synchronous meetings that derail distributed product sprints.</p>
      <p>Need structured mentorship alongside your real-world portfolio push? Connect with peers across <a href="/events">Sofe Node ecosystem events</a>, study our curated <a href="/blog">regional Web3 market briefings</a>, review our <a href="/editorial-guidelines">editorial standards</a>, and strengthen core protocol skills inside <a href="/courses/foundation">Blockchain Foundations</a> so both your technical vocabulary and wallet security meet international standards before hiring managers evaluate your work.</p>
    `,
    corrections: [],
  },
  {
    id: 'understanding-crypto-bounties',
    slug: 'understanding-crypto-bounties',
    title: 'Understanding Crypto Bounties: How Students Earn While Learning',
    excerpt: 'Protocol partner bounties let African students solve scoped real-world tasks, earn stablecoins legally, and graduate with an employer-verified portfolio.',
    category: 'web3',
    format: 'beginner_primer',
    tags: ['Bounties', 'Students', 'Earn While Learning'],
    author: 'Sofe Research',
    author_id: 'sofe-research',
    cover_image_url: '',
    cover_alt: 'Students completing scoped protocol bounties to earn stablecoin rewards',
    published_at: '2026-03-05T09:00:00.000Z',
    updated_at: '2026-12-10T11:00:00.000Z',
    status: 'published',
    is_featured: false,
    read_time: '4 min read',
    sofe_perspective: 'Bounties close the notorious experience trap: students get structured feedback from ecosystem reviewers while proving competence long before graduation.',
    contentHtml: `
      <p>Every ambitious university student across Africa runs into the same frustrating entry-level paradox shortly before graduation: entry-level job descriptions ask for two years of hands-on industry experience, yet almost nobody opens paid seats so newcomers can build that initial track record. Structured protocol bounties solve this bottleneck by converting real protocol needs into transparent, merit-based micro-commissions open to verified learners.</p>
      <h2>How Scoped Protocol Bounties Work in Practice</h2>
      <p>When a Layer-1 blockchain, DeFi wallet, or Web3 infrastructure partner prepares a product launch or campus campaign, teams break high-value deliverables into clearly scoped competitions or fixed-reward tasks. Examples span shipping sample SDK integrations, testing wallet UX edge cases, writing localized beginner documentation, designing campaign visuals, or organizing verified campus educational sessions. Rather than relying on personal connections, every eligible applicant submits their actual work against published acceptance criteria and deadlines.</p>
      <h2>Why Quality Verification Beats Low-Effort Automated Entries</h2>
      <p>Open bounty ecosystems quickly fail when platforms reward rushed copy-paste AI text instead of genuine work. Serious protocol sponsors look for verifiable evidence: live staging links, clean GitHub repositories, reproducible bug screenshots, thoughtful regional insights, and authentic community metrics. Inside <a href="/bounties">Sofe Node Bounties</a>, students who finish <a href="/courses/foundation">our foundational blockchain training</a> qualify for vetted partner tracks, earn XP reputation multipliers, and build a tamper-evident achievement history tied directly to their public profile.</p>
      <h2>How to Structure a Winning First Bounty Submission</h2>
      <p>Most contenders lose bounties not because they lack talent, but because they skip instructions or present sloppy final links. Before submitting any deliverable, treat it like a paid client milestone:</p>
      <ul>
        <li>Verify every rubric item line by line—checking word limits, repository visibility, screenshots, and target wallet or network requirements.</li>
        <li>Include a brief two-paragraph executive summary explaining what you built, what edge cases you tested, and measurable findings reviewers can verify in thirty seconds.</li>
        <li>Ensure all shared links (Google Docs, GitHub repos, Figma frames, or testnet explorer URLs) have public view permissions enabled prior to submission.</li>
        <li>Submit well before the final countdown so reviewer questions or link permissions never cost you eligibility.</li>
      </ul>
      <h2>Handling Reviewer Feedback, Payout Timing &amp; Multi-Track Reputation</h2>
      <p>Treat every review cycle as an active coaching loop rather than a single lottery ticket. When ecosystem judges publish notes or ask clarifying questions on a pull request or analytical report, respond concisely with reproducible steps and updated fixes within 24 hours. Keep track of eligibility gates before starting work: many partner sprints require verified student profiles, completed foundational safety modules, and clean non-plagiarized citations. Taking twenty minutes to verify formatting and original ownership up front saves hours of disqualified effort.</p>
      <p>Equally important, document payout workflows safely before prize distribution begins. Confirm your preferred settlement option inside your dashboard—keeping wallet security tight, never clicking unsolicited Discord claim DMs after bounty announcements, and tracking each completed project in a public portfolio index alongside verified certificates. Over one academic semester, four well-executed bounty submissions create stronger evidence for remote internships and protocol grants than dozens of generic attendance certificates combined.</p>
      <h2>From Micro-Rewards to Long-Term Fellowships &amp; Ecosystem Roles</h2>
      <p>Even when fifty talented African students compete for top bounty slots, sponsors regularly recruit standout runners-up for longer ambassador retainers, technical writing contracts, ecosystem fellowships, and summer developer grants. Global hiring managers also inspect historical bounty logs closely when screening applicants for paid remote developer relations, community operations, and research analyst positions because accepted bounty deliverables prove real reliability under unambiguous technical deadlines. Pair steady structured study across <a href="/academy">Sofe Node Academy</a> with carefully documented <a href="/bounties">bounty submissions</a>, <a href="/editorial-guidelines">editorial research standards</a>, and our <a href="/blog">regional deep dives</a>, so you graduate with verifiable global proof of consistent Web3 execution across live protocols, open testnets, and partner ecosystems worldwide.</p>
    `,
    corrections: [],
  },
];

export function normalizePostDoc(id, data = {}) {
  const title = data.title || 'Untitled Brief';
  const slug = slugifyPost(data.slug || id || title) || id;
  const contentHtml = data.contentHtml || data.content || '';
  const wordCount = Number(data.word_count) || countEditorialWords(contentHtml);
  const excerpt = data.excerpt || data.snippet || data.summary || stripHtmlToText(contentHtml).slice(0, 165);
  const format = ARTICLE_FORMATS[data.format] ? data.format : 'deep_dive';

  return {
    id,
    slug,
    title,
    excerpt,
    snippet: excerpt,
    category: data.category || 'web3',
    format,
    tags: Array.isArray(data.tags) ? data.tags : [],
    author: data.author || 'Sofe Editorial',
    author_id: data.author_id || 'sofe-research',
    author_role: data.author_role || '',
    cover_image_url: normalizeEditorialImageUrl(data.cover_image_url || ''),
    cover_alt: data.cover_alt || title,
    sofe_perspective: data.sofe_perspective || '',
    is_featured: Boolean(data.is_featured),
    is_sponsored: format === 'sponsored' || Boolean(data.is_sponsored),
    sponsor_name: data.sponsor_name || '',
    status: data.status || 'published',
    scheduled_at: data.scheduled_at?.toDate ? data.scheduled_at.toDate().toISOString() : (data.scheduled_at || null),
    featured_scheduled_date: data.featured_scheduled_date || '',
    published_at: data.published_at?.toDate ? data.published_at.toDate().toISOString() : (data.published_at || data.scheduled_at?.toDate?.().toISOString?.() || data.scheduled_at || data.created_at?.toDate?.().toISOString?.() || new Date().toISOString()),
    updated_at: data.updated_at?.toDate ? data.updated_at.toDate().toISOString() : (data.updated_at || null),
    corrections: Array.isArray(data.corrections) ? data.corrections : [],
    views: Number(data.views || 0),
    word_count: wordCount,
    read_time: data.read_time || `${Math.max(1, Math.ceil(wordCount / 210))} min read`,
    contentHtml,
    seo_title: data.seo_title || title,
    seo_description: data.seo_description || excerpt,
    active_pillar: data.active_pillar || '',
    daily_brief_date: data.daily_brief_date || '',
    daily_brief_slot: Number(data.daily_brief_slot || 0) || null,
    sidebar_video_ad: data.sidebar_video_ad && data.sidebar_video_ad.youtube_url
      ? {
          youtube_url: String(data.sidebar_video_ad.youtube_url || '').trim(),
          label: String(data.sidebar_video_ad.label || 'Sponsored').trim(),
          title: String(data.sidebar_video_ad.title || '').trim(),
          cta_text: String(data.sidebar_video_ad.cta_text || '').trim(),
          cta_url: String(data.sidebar_video_ad.cta_url || '').trim(),
        }
      : null,
  };
}

export function isPostLiveNow(post = {}) {
  if (!post) return false;
  if (post.status === 'published') return true;
  if (post.status === 'scheduled' && post.scheduled_at) {
    const ms = new Date(post.scheduled_at).getTime();
    return Number.isFinite(ms) && ms <= Date.now();
  }
  return false;
}

export function getWatTodaySlugKey() {
  return new Date(Date.now() + 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function resolveActiveHeroSlug(merchandising = {}, posts = []) {
  const todayWat = getWatTodaySlugKey();
  const bySlug = new Set((posts || []).map((p) => String(p.slug || '').toLowerCase()));

  const scheduledForToday = merchandising?.scheduled_featured?.[todayWat];
  if (scheduledForToday && (!bySlug.size || bySlug.has(String(scheduledForToday).toLowerCase()))) {
    return String(scheduledForToday).toLowerCase();
  }

  const postScheduledFeatured = (posts || []).find((p) => p.featured_scheduled_date === todayWat);
  if (postScheduledFeatured?.slug) return String(postScheduledFeatured.slug).toLowerCase();

  const manualHero = String(merchandising?.hero_post_slug || '').trim().toLowerCase();
  if (manualHero && (!bySlug.size || bySlug.has(manualHero))) return manualHero;

  const flagged = (posts || []).find((p) => p.is_featured);
  return (flagged?.slug || posts?.[0]?.slug || 'why-africa-poised-to-lead-web3').toLowerCase();
}
