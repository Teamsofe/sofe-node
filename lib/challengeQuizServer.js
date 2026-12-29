export const CHALLENGE_QUESTION_POOLS = {
  'mod-1': [
    {
      id: 'm1-q1',
      text: 'What makes a blockchain ledger fundamentally distinct from a centralized cloud database?',
      options: [
        'It requires no internet connection to query records',
        'It is immutable, append-only, and synchronized across distributed nodes',
        'It encrypts data with proprietary corporate passwords',
        'It only operates when run on government servers',
      ],
      correct: 1,
      explanation: 'Blockchains are append-only distributed ledgers maintained by independent nodes without a central gatekeeper.',
    },
    {
      id: 'm1-q2',
      text: 'What role does a cryptographic hash function (like SHA-256) play in a blockchain?',
      options: [
        'It calculates annual staking dividends automatically',
        'It converts transactions into fixed-length mathematical fingerprints that chain blocks together',
        'It compresses video files stored inside smart contracts',
        'It guarantees zero gas fees for miners',
      ],
      correct: 1,
      explanation: 'Hashes link each block to the previous block hash, making tampering computationally detectable.',
    },
    {
      id: 'm1-q3',
      text: 'If a malicious actor attempts to alter a transaction in a block 10 blocks in the past, what happens?',
      options: [
        'The blockchain automatically accepts the newest change',
        'Only that single block changes; later blocks remain valid',
        'The block hash changes, invalidating all subsequent block hashes and being rejected by the network consensus',
        'The miner receives a fine deducted from their wallet',
      ],
      correct: 2,
      explanation: 'Because every subsequent block references the previous hash, altering one block breaks the entire forward chain.',
    },
  ],
  default: [
    {
      id: 'def-q1',
      text: 'In Web3 non-custodial wallets, what does your 12 or 24-word Secret Recovery Phrase represent?',
      options: [
        'A temporary password that resets every 30 days',
        'The master seed used to derive all your private keys and addresses',
        'The verification code sent via SMS by your wallet provider',
        'A public username you share to receive payments',
      ],
      correct: 1,
      explanation: 'Your seed phrase is the master mathematical root of your private keys. Anyone with it controls your assets.',
    },
    {
      id: 'def-q2',
      text: 'What is a "Smart Contract" in practical terms?',
      options: [
        'A legal PDF agreement signed using DocuSign',
        'Self-executing code deployed to a blockchain that runs exactly as programmed without intermediaries',
        'An AI algorithm that predicts cryptocurrency price swings',
        'A banking license issued by a central monetary authority',
      ],
      correct: 1,
      explanation: 'Smart contracts are immutable programs on-chain that automatically enforce rules and state transitions.',
    },
    {
      id: 'def-q3',
      text: 'Why do Web3 protocols reward validators and miners with native tokens?',
      options: [
        'To incentivize nodes to honestly secure the network and order transactions according to consensus',
        'Because traditional banks refuse to pay network electricity bills',
        'To artificially inflate market capitalization on social media',
        'To pay royalties to the original software inventors',
      ],
      correct: 0,
      explanation: 'Economic incentives align the self-interest of independent operators with the security of the decentralized network.',
    },
  ],
};

export const MODULE_NAMES = {
  'mod-1': 'Introduction to Blockchain & Cryptography',
  'mod-2': 'Consensus Mechanisms & Smart Contracts',
  'mod-3': 'Wallets, Security & DeFi Architecture',
  default: 'Blockchain & Web3 Foundation',
};
