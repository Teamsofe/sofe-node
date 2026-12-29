'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';

const MODULE_NAMES = {
  'mod-1': 'Introduction to Blockchain & Cryptography',
  'mod-2': 'Consensus Mechanisms & Smart Contracts',
  'mod-3': 'Wallets, Security & DeFi Architecture',
  'default': 'Blockchain & Web3 Foundation'
};

export default function ChallengeClient() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const refCode = searchParams.get('ref') || 'SOFE';
  const moduleId = searchParams.get('module') || 'mod-1';
  const referrerScore = parseInt(searchParams.get('score') || '97', 10);
  const referrerName = searchParams.get('student') ? decodeURIComponent(searchParams.get('student')) : 'A Sofe Node Builder';

  const [moduleTitle, setModuleTitle] = useState(MODULE_NAMES[moduleId] || MODULE_NAMES['default']);
  const [questions, setQuestions] = useState([]);
  const [questionsLoading, setQuestionsLoading] = useState(true);
  const [questionsError, setQuestionsError] = useState('');
  const [grading, setGrading] = useState(false);
  const [serverResult, setServerResult] = useState(null);

  // Game state: 'lobby' | 'playing' | 'results'
  const [phase, setPhase] = useState('lobby');
  const [currentIdx, setCurrentIdx] = useState(0);
  const [userAnswers, setUserAnswers] = useState({});
  const userAnswersRef = useRef({});
  const submittedRef = useRef(false);
  const [timeLeft, setTimeLeft] = useState(60);
  const timerRef = useRef(null);

  useEffect(() => {
    let active = true;
    setQuestionsLoading(true);
    setQuestionsError('');
    fetch(`/api/challenge?module=${encodeURIComponent(moduleId)}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || 'Could not load challenge questions.');
        if (!active) return;
        setQuestions(Array.isArray(data.questions) ? data.questions : []);
        if (data.moduleTitle) setModuleTitle(data.moduleTitle);
      })
      .catch((err) => {
        if (!active) return;
        setQuestionsError(err?.message || 'Could not load challenge questions.');
      })
      .finally(() => {
        if (active) setQuestionsLoading(false);
      });
    return () => { active = false; };
  }, [moduleId]);

  const submitChallengeToServer = async (finalAnswers) => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    if (timerRef.current) clearInterval(timerRef.current);
    setGrading(true);
    try {
      const res = await fetch('/api/challenge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ moduleId, answers: finalAnswers }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setServerResult(data);
      } else {
        setServerResult({ correctCount: 0, total: questions.length || 3, scorePct: 0, results: [] });
      }
    } catch (_) {
      setServerResult({ correctCount: 0, total: questions.length || 3, scorePct: 0, results: [] });
    } finally {
      setGrading(false);
      setPhase('results');
    }
  };

  // Start the 60s timer
  const startChallenge = () => {
    if (!questions.length) return;
    submittedRef.current = false;
    setServerResult(null);
    setPhase('playing');
    setTimeLeft(60);
    setCurrentIdx(0);
    setUserAnswers({});
    userAnswersRef.current = {};

    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timerRef.current);
          submitChallengeToServer(userAnswersRef.current);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  const handleSelectAnswer = (optionIdx) => {
    if (grading || !questions.length) return;
    const updated = { ...userAnswersRef.current, [currentIdx]: optionIdx };
    userAnswersRef.current = updated;
    setUserAnswers(updated);

    if (currentIdx + 1 < questions.length) {
      setCurrentIdx(currentIdx + 1);
    } else {
      submitChallengeToServer(updated);
    }
  };

  const totalQuestions = serverResult?.total ?? (questions.length || 3);
  const correctCount = serverResult?.correctCount ?? 0;
  const userScorePct = serverResult?.scorePct ?? 0;
  const didWin = userScorePct >= referrerScore;

  const signupUrl = `/signup?ref=${encodeURIComponent(refCode)}&challenge=completed&score=${userScorePct}&bonus=15&discount=CHALLENGE20`;

  return (
    <div style={{
      minHeight: '100vh',
      background: 'linear-gradient(180deg, #040812 0%, #060B17 50%, #0A1329 100%)',
      color: '#FFFFFF',
      fontFamily: 'Poppins, system-ui, -apple-system, sans-serif',
      padding: '2rem 1.25rem 4rem',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      position: 'relative',
      overflow: 'hidden'
    }}>
      {/* Background Ambient Glows */}
      <div style={{
        position: 'absolute',
        top: '-10%',
        left: '20%',
        width: '500px',
        height: '500px',
        background: 'radial-gradient(circle, rgba(20,40,255,0.18) 0%, transparent 70%)',
        pointerEvents: 'none'
      }} />
      <div style={{
        position: 'absolute',
        bottom: '-10%',
        right: '15%',
        width: '450px',
        height: '450px',
        background: 'radial-gradient(circle, rgba(255,138,0,0.15) 0%, transparent 70%)',
        pointerEvents: 'none'
      }} />

      {/* Top Navbar */}
      <div style={{
        width: '100%',
        maxWidth: 680,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: '2rem',
        zIndex: 2
      }}>
        <Link href="/" style={{ display: 'flex', alignItems: 'center', textDecoration: 'none' }}>
          <img
            src="/images/Nodes/SofeLogoHome.png"
            alt="Sofe Node"
            style={{
              height: 34,
              width: 'auto',
              filter: 'brightness(1.5) saturate(1.3) drop-shadow(0 0 8px rgba(0,180,255,0.4))'
            }}
          />
        </Link>
        <span style={{
          fontSize: '0.74rem',
          fontWeight: 700,
          background: 'rgba(255,138,0,0.15)',
          border: '1px solid #FF8A00',
          color: '#FFB03A',
          padding: '0.35rem 0.85rem',
          borderRadius: 20,
          textTransform: 'uppercase',
          letterSpacing: '1px'
        }}>
          <i className="fa-solid fa-bolt" aria-hidden="true" /> Live Peer Challenge
        </span>
      </div>

      {/* Main Card Container */}
      <div style={{
        width: '100%',
        maxWidth: 680,
        background: 'rgba(9, 17, 36, 0.85)',
        backdropFilter: 'blur(16px)',
        border: '1px solid rgba(20, 40, 255, 0.3)',
        borderRadius: 20,
        padding: '2.25rem 2rem',
        boxShadow: '0 20px 60px rgba(0, 0, 0, 0.7)',
        zIndex: 2
      }}>

        {/* ── PHASE 1: LOBBY ── */}
        {phase === 'lobby' && (
          <div style={{ textAlign: 'center' }}>
            <div style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.4rem 1rem',
              background: 'rgba(0, 229, 255, 0.12)',
              border: '1px solid #00E5FF',
              borderRadius: 30,
              color: '#00E5FF',
              fontSize: '0.8rem',
              fontWeight: 700,
              marginBottom: '1.25rem'
            }}>
              <i className="fa-solid fa-shield-halved" aria-hidden="true" /> Direct Student Challenge
            </div>

            <h1 style={{ fontSize: '1.85rem', fontWeight: 800, lineHeight: 1.3, marginBottom: '0.75rem' }}>
              Think you know Web3 better than <span style={{ color: '#FF8A00' }}>{referrerName}</span>?
            </h1>

            <p style={{ color: 'rgba(238, 244, 255, 0.75)', fontSize: '0.92rem', lineHeight: 1.6, maxWidth: 520, margin: '0 auto 1.75rem' }}>
              {referrerName} just scored <strong>{referrerScore}%</strong> on the <em>{moduleTitle}</em> assessment on Sofe Node Academy.
              Answer 3 rapid-fire questions in 60 seconds to beat their score.
            </p>

            {/* Scorecard Callout Card */}
            <div style={{
              background: '#060B17',
              border: '1px solid rgba(255, 138, 0, 0.35)',
              borderRadius: 12,
              padding: '1.25rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-around',
              gap: '1rem',
              marginBottom: '2rem'
            }}>
              <div>
                <div style={{ fontSize: '0.72rem', color: 'rgba(200,215,240,0.6)', textTransform: 'uppercase', fontWeight: 700 }}>
                  Referrer Score
                </div>
                <div style={{ fontSize: '2.2rem', fontWeight: 800, color: '#00E5FF' }}>
                  {referrerScore}%
                </div>
              </div>

              <div style={{ height: 40, width: 1, background: 'rgba(255,255,255,0.1)' }} />

              <div>
                <div style={{ fontSize: '0.72rem', color: 'rgba(200,215,240,0.6)', textTransform: 'uppercase', fontWeight: 700 }}>
                  Challenge Clock
                </div>
                <div style={{ fontSize: '2.2rem', fontWeight: 800, color: '#FF8A00' }}>
                  60s
                </div>
              </div>

              <div style={{ height: 40, width: 1, background: 'rgba(255,255,255,0.1)' }} />

              <div>
                <div style={{ fontSize: '0.72rem', color: 'rgba(200,215,240,0.6)', textTransform: 'uppercase', fontWeight: 700 }}>
                  Reward
                </div>
                <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#10B981', marginTop: '0.4rem' }}>
                  +15 XP & 20% OFF
                </div>
              </div>
            </div>

            <button
              onClick={startChallenge}
              disabled={questionsLoading || !questions.length}
              style={{
                width: '100%',
                padding: '1rem',
                fontSize: '1rem',
                fontWeight: 800,
                background: 'linear-gradient(135deg, #FF8A00 0%, #FE8206 50%, #E65100 100%)',
                color: '#fff',
                border: 'none',
                borderRadius: 12,
                cursor: questionsLoading || !questions.length ? 'not-allowed' : 'pointer',
                opacity: questionsLoading || !questions.length ? 0.65 : 1,
                boxShadow: '0 8px 25px rgba(255,138,0,0.4)',
                transition: 'transform 0.15s ease'
              }}
            >
              {questionsLoading ? 'Loading Challenge…' : questionsError ? 'Challenge Unavailable' : <>Accept Challenge &amp; Start 60s Clock <i className="fa-solid fa-bolt" aria-hidden="true" /></>}
            </button>
            {questionsError && (
              <p style={{ marginTop: '0.65rem', fontSize: '0.78rem', color: '#f87171' }}>{questionsError}</p>
            )}
          </div>
        )}

        {/* ── PHASE 2: PLAYING ── */}
        {phase === 'playing' && questions[currentIdx] && (
          <div>
            {/* Header info */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: '1rem'
            }}>
              <span style={{ fontSize: '0.82rem', fontWeight: 700, color: '#00E5FF' }}>
                Question {currentIdx + 1} of {questions.length}
              </span>
              <span style={{
                fontSize: '0.92rem',
                fontWeight: 800,
                color: timeLeft < 15 ? '#FF5555' : '#FF8A00'
              }}>
                ⏱ {timeLeft}s remaining
              </span>
            </div>

            {/* Time progress bar */}
            <div style={{
              width: '100%',
              height: 6,
              background: 'rgba(255,255,255,0.08)',
              borderRadius: 3,
              overflow: 'hidden',
              marginBottom: '1.75rem'
            }}>
              <div style={{
                height: '100%',
                width: `${(timeLeft / 60) * 100}%`,
                background: timeLeft < 15 ? '#FF5555' : 'linear-gradient(90deg, #00E5FF, #FF8A00)',
                transition: 'width 1s linear'
              }} />
            </div>

            {/* Question Card */}
            <h2 style={{
              fontSize: '1.15rem',
              fontWeight: 700,
              lineHeight: 1.5,
              marginBottom: '1.5rem',
              color: '#FFFFFF'
            }}>
              {questions[currentIdx].text}
            </h2>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {questions[currentIdx].options.map((opt, optIdx) => (
                <button
                  key={optIdx}
                  onClick={() => handleSelectAnswer(optIdx)}
                  style={{
                    textAlign: 'left',
                    padding: '1rem 1.25rem',
                    borderRadius: 10,
                    background: 'rgba(255,255,255,0.05)',
                    border: '1px solid rgba(20,40,255,0.25)',
                    color: '#EEF4FF',
                    fontSize: '0.88rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '0.75rem'
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = 'rgba(20,40,255,0.2)';
                    e.currentTarget.style.borderColor = '#00E5FF';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = 'rgba(255,255,255,0.05)';
                    e.currentTarget.style.borderColor = 'rgba(20,40,255,0.25)';
                  }}
                >
                  <span style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: 24,
                    height: 24,
                    borderRadius: '50%',
                    background: 'rgba(255,255,255,0.1)',
                    fontSize: '0.75rem',
                    fontWeight: 800,
                    flexShrink: 0
                  }}>
                    {String.fromCharCode(65 + optIdx)}
                  </span>
                  <span style={{ lineHeight: 1.4 }}>{opt}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* ── PHASE 3: RESULTS & CONVERSION ── */}
        {phase === 'results' && (
          <div style={{ textAlign: 'center' }}>
            {/* Header Badge */}
            <div style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: '0.35rem 0.9rem',
              borderRadius: 20,
              fontSize: '0.78rem',
              fontWeight: 800,
              background: didWin ? 'rgba(16, 185, 129, 0.15)' : 'rgba(255, 138, 0, 0.15)',
              border: `1px solid ${didWin ? '#10B981' : '#FF8A00'}`,
              color: didWin ? '#10B981' : '#FFB03A',
              marginBottom: '1rem'
            }}>
              {didWin ? <><i className="fa-solid fa-trophy" aria-hidden="true" /> PEER CHALLENGE WON!</> : <><i className="fa-solid fa-bolt" aria-hidden="true" /> CHALLENGE COMPLETED!</>}
            </div>

            <h1 style={{ fontSize: '1.75rem', fontWeight: 800, marginBottom: '0.5rem' }}>
              {didWin
                ? `You outperformed ${referrerName}!`
                : `Solid effort against ${referrerName}!`}
            </h1>

            <p style={{ color: 'rgba(238, 244, 255, 0.75)', fontSize: '0.88rem', marginBottom: '1.75rem' }}>
              {correctCount} of {totalQuestions} questions answered correctly.
            </p>

            {/* Head to Head Comparison */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '1rem',
              marginBottom: '1.75rem'
            }}>
              <div style={{
                background: 'rgba(0, 229, 255, 0.08)',
                border: '1px solid rgba(0, 229, 255, 0.3)',
                borderRadius: 12,
                padding: '1.25rem 1rem'
              }}>
                <div style={{ fontSize: '0.74rem', color: '#00E5FF', fontWeight: 700, textTransform: 'uppercase' }}>
                  Your Score
                </div>
                <div style={{ fontSize: '2.5rem', fontWeight: 800, color: '#00E5FF', marginTop: '0.2rem' }}>
                  {userScorePct}%
                </div>
                <div style={{ fontSize: '0.72rem', color: 'rgba(238,244,255,0.6)', marginTop: '0.2rem' }}>
                  {correctCount}/{totalQuestions} Correct
                </div>
              </div>

              <div style={{
                background: 'rgba(255, 138, 0, 0.08)',
                border: '1px solid rgba(255, 138, 0, 0.3)',
                borderRadius: 12,
                padding: '1.25rem 1rem'
              }}>
                <div style={{ fontSize: '0.74rem', color: '#FF8A00', fontWeight: 700, textTransform: 'uppercase' }}>
                  {referrerName}
                </div>
                <div style={{ fontSize: '2.5rem', fontWeight: 800, color: '#FF8A00', marginTop: '0.2rem' }}>
                  {referrerScore}%
                </div>
                <div style={{ fontSize: '0.72rem', color: 'rgba(238,244,255,0.6)', marginTop: '0.2rem' }}>
                  Verified Assessment
                </div>
              </div>
            </div>

            {/* 24-HOUR DISCOUNT PROMO CARD */}
            <div style={{
              background: 'linear-gradient(135deg, rgba(20,40,255,0.2) 0%, rgba(255,138,0,0.15) 100%)',
              border: '1px solid #FF8A00',
              borderRadius: 14,
              padding: '1.25rem 1.5rem',
              textAlign: 'left',
              marginBottom: '1.75rem'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                <span style={{ fontSize: '0.78rem', fontWeight: 800, color: '#FF8A00', textTransform: 'uppercase' }}>
                  <i className="fa-solid fa-fire" aria-hidden="true" /> 24-Hour Special Reward
                </span>
                <span style={{
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  background: 'rgba(255, 85, 85, 0.2)',
                  border: '1px solid #FF5555',
                  color: '#FF8888',
                  padding: '0.2rem 0.6rem',
                  borderRadius: 10
                }}>
                  ⏱ Expires in 24:00:00
                </span>
              </div>

              <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#FFFFFF', marginBottom: '0.35rem' }}>
                20% Discount Unlocked: Foundational Web3 Course
              </div>

              <p style={{ fontSize: '0.78rem', color: 'rgba(238,244,255,0.8)', lineHeight: 1.5, margin: 0 }}>
                Create your account in 10 seconds to claim your <strong>+15 XP</strong>, lock in your leaderboard rank, and apply your <strong>20% discount</strong> to become a validated Web3 builder.
              </p>
            </div>

            {/* Big Action Button */}
            <button
              onClick={() => router.push(signupUrl)}
              style={{
                width: '100%',
                padding: '1.1rem',
                fontSize: '1rem',
                fontWeight: 800,
                background: 'linear-gradient(135deg, #FF8A00 0%, #FE8206 50%, #E65100 100%)',
                color: '#FFFFFF',
                borderRadius: 12,
                border: 'none',
                boxShadow: '0 8px 30px rgba(255,138,0,0.4)',
                cursor: 'pointer',
                marginBottom: '0.75rem'
              }}
            >
              Claim +15 XP & 20% Discount on Enrollment →
            </button>

            <button
              onClick={startChallenge}
              style={{
                background: 'transparent',
                border: 'none',
                color: 'rgba(200,215,240,0.65)',
                fontSize: '0.78rem',
                cursor: 'pointer',
                textDecoration: 'underline'
              }}
            >
              Retake Challenge
            </button>
          </div>
        )}
      </div>

      {/* Footer Branding */}
      <div style={{
        marginTop: '2rem',
        fontSize: '0.74rem',
        color: 'rgba(200,215,240,0.5)',
        textAlign: 'center',
        zIndex: 2
      }}>
        Sofe Node Academy • Web3 Ecosystem • Verified Talent Network
      </div>
    </div>
  );
}
