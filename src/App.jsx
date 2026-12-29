import { useCallback, useEffect, useRef, useState } from 'react'
import { audioSources } from './audioSources.js'
import { categories, createQuizQuestion, createSequenceQuestion } from './learningData.js'
import { readScore, readSetting, writeSetting } from './storage.js'
import { writingSteps } from './writingData.js'
import { calculateTraceScore } from './writingScore.js'
import './App.css'

const completedStorageKey = 'tamil-completed-lessons'
const penColorStorageKey = 'tamil-trace-pen-color'
const defaultPenColor = '#355b4b'
const writingQuizPassScore = 60
const practiceModes = [
  { id: 'sound', title: 'Hear a sound', tamilTitle: 'ஒலியைக் கேள்' },
  { id: 'sequence', title: 'Fill the blank', tamilTitle: 'விடுபட்ட எழுத்து' },
  { id: 'match', title: 'Match letters', tamilTitle: 'எழுத்தைப் பொருத்து' },
  { id: 'write', title: 'Write letters', tamilTitle: 'எழுத்துகளை எழுதுக' },
]

function readCompletedLessons() {
  const saved = readSetting(completedStorageKey) ?? ''
  return saved.split(',').filter((id) => categories.some((category) => category.id === id))
}

function useCanvasDrawing({ canvasRef, disabled = false, lineWidth, color, onStrokeEnd }) {
  const activePointer = useRef(null)
  const strokeRect = useRef(null)

  const cancel = useCallback(() => {
    const canvas = canvasRef.current
    const pointerId = activePointer.current
    activePointer.current = null
    strokeRect.current = null
    if (canvas && pointerId !== null && canvas.hasPointerCapture?.(pointerId)) {
      canvas.releasePointerCapture?.(pointerId)
    }
  }, [canvasRef])

  useEffect(() => {
    window.addEventListener('blur', cancel)
    return () => {
      window.removeEventListener('blur', cancel)
      cancel()
    }
  }, [cancel])

  function point(event, rect) {
    const canvas = canvasRef.current
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    }
  }

  function start(event) {
    if (disabled || activePointer.current !== null) return
    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')
    const rect = canvas.getBoundingClientRect()
    strokeRect.current = rect
    const { x, y } = point(event, rect)
    try {
      canvas.setPointerCapture(event.pointerId)
    } catch {
      // Drawing still works without capture while the pointer stays over the canvas.
    }
    activePointer.current = event.pointerId
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.lineWidth = lineWidth
    ctx.strokeStyle = color
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x, y)
    ctx.stroke()
  }

  function move(event) {
    if (event.pointerId !== activePointer.current || !strokeRect.current) return
    const ctx = canvasRef.current.getContext('2d')
    const { x, y } = point(event, strokeRect.current)
    ctx.lineTo(x, y)
    ctx.stroke()
  }

  function stop(event) {
    if (event.pointerId !== activePointer.current) return
    cancel()
    onStrokeEnd()
  }

  return {
    onPointerDown: start,
    onPointerMove: move,
    onPointerUp: stop,
    onPointerCancel: stop,
    onLostPointerCapture: stop,
  }
}

function makeQuiz(letters, mode = 'sound') {
  return {
    questions: mode === 'write' ? [] : Array.from({ length: 5 }, () =>
      mode === 'sequence' ? createSequenceQuestion(letters) : createQuizQuestion(letters),
    ),
    questionIndex: 0,
    correct: 0,
    selectedId: null,
    finished: false,
    mode,
    answerScore: null,
  }
}

const guidePixelsCache = new Map()

function getGuidePixels(glyph, fontSize, width, height) {
  const key = `${glyph}:${fontSize}:${width}x${height}`
  let pixels = guidePixelsCache.get(key)
  if (pixels) return pixels

  const guideCanvas = document.createElement('canvas')
  guideCanvas.width = width
  guideCanvas.height = height
  const guideContext = guideCanvas.getContext('2d')
  guideContext.fillStyle = '#000'
  guideContext.font = `${fontSize}px "Nirmala UI", Latha, "Arial Unicode MS", sans-serif`
  guideContext.textAlign = 'center'
  guideContext.textBaseline = 'middle'
  guideContext.fillText(glyph, width / 2, height / 2)
  pixels = guideContext.getImageData(0, 0, width, height).data

  // Bound cache memory on low-end devices; most sessions trace a handful of glyphs.
  if (guidePixelsCache.size >= 12) guidePixelsCache.delete(guidePixelsCache.keys().next().value)
  guidePixelsCache.set(key, pixels)
  return pixels
}

function scoreCanvasTrace(canvas, glyph, fontSize) {
  const tracePixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data
  const guidePixels = getGuidePixels(glyph, fontSize, canvas.width, canvas.height)
  return calculateTraceScore(tracePixels, guidePixels)
}

function TraceCanvas({ glyph, onPrevious, onNext, hasPrevious, hasNext }) {
  const canvasRef = useRef(null)
  const [score, setScore] = useState(null)
  const penColors = [
    { name: 'Red', value: '#b84b4b' },
    { name: 'Green', value: '#355b4b' },
    { name: 'Light pink', value: '#efb4c3' },
    { name: 'Pink', value: '#d98ba4' },
    { name: 'Dark pink', value: '#c96f91' },
  ]
  const [penColor, setPenColor] = useState(() => {
    const saved = readSetting(penColorStorageKey)
    return penColors.some((color) => color.value === saved) ? saved : defaultPenColor
  })
  const drawing = useCanvasDrawing({
    canvasRef,
    lineWidth: 9,
    color: penColor,
    onStrokeEnd: () => setScore(scoreCanvasTrace(canvasRef.current, glyph, 172)),
  })

  function selectPenColor(value) {
    writeSetting(penColorStorageKey, value)
    setPenColor(value)
  }

  function clear() {
    const canvas = canvasRef.current
    canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height)
    setScore(null)
  }

  return (
    <div className="trace-wrap">
      <div className="trace-board">
        <span className="trace-guide" lang="ta" aria-hidden="true">{glyph}</span>
        <canvas
          ref={canvasRef}
          className="trace-canvas"
          width="280"
          height="280"
          role="img"
          aria-label={`Trace ${glyph}`}
          {...drawing}
        />
      </div>
      <div className="trace-navigation" aria-label="Navigate letters">
        <button type="button" className="clear-button" onClick={onPrevious} disabled={!hasPrevious}>
          ← Previous · முன்னது
        </button>
        <button type="button" className="clear-button" onClick={onNext} disabled={!hasNext}>
          Next · அடுத்து →
        </button>
      </div>
      <div className="trace-actions">
        <div className="pen-colors" role="group" aria-label="Writing color">
          {penColors.map((color) => (
            <button
              key={color.value}
              className={penColor === color.value ? 'pen-color selected' : 'pen-color'}
              style={{ '--pen-color': color.value }}
              type="button"
              title={color.name}
              aria-label={`${color.name} writing color`}
              aria-pressed={penColor === color.value}
              onClick={() => selectPenColor(color.value)}
            />
          ))}
        </div>
        <button className="clear-button" onClick={clear}>Clear · அழி</button>
      </div>
      {score !== null && (
        <div className="trace-score" aria-live="polite">
          <strong>{score}</strong>
          <span>/ 100 · மதிப்பெண்</span>
        </div>
      )}
    </div>
  )
}

function ConfettiBurst() {
  return (
    <span className="confetti-burst" aria-hidden="true">
      {Array.from({ length: 8 }, (_, index) => (
        <span className="confetti-piece" key={index} />
      ))}
    </span>
  )
}

function QuizWritingAnswer({ glyph, onSubmit }) {
  const canvasRef = useRef(null)
  const [score, setScore] = useState(null)
  const [submitted, setSubmitted] = useState(false)
  const drawing = useCanvasDrawing({
    canvasRef,
    disabled: submitted,
    lineWidth: 8,
    color: defaultPenColor,
    onStrokeEnd: () => setScore(scoreCanvasTrace(canvasRef.current, glyph, 92)),
  })

  function clear() {
    const canvas = canvasRef.current
    canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height)
    setScore(null)
  }

  function checkAnswer() {
    if (score === null || submitted) return
    setSubmitted(true)
    onSubmit(score)
  }

  return (
    <div className="quiz-writing-answer">
      <p className="quiz-writing-hint">Write the missing letter · விடுபட்ட எழுத்தை எழுதுங்கள்</p>
      <div className="quiz-writing-board">
        <canvas
          ref={canvasRef}
          width="280"
          height="160"
          role="img"
          aria-label="Write your answer here"
          {...drawing}
        />
      </div>
      <div className="quiz-writing-actions">
        <button className="clear-button" type="button" onClick={clear} disabled={submitted}>
          Clear · அழி
        </button>
        <button className="primary-button" type="button" onClick={checkAnswer} disabled={score === null || submitted}>
          Check answer · சரிபார்
        </button>
      </div>
      {score !== null && <p className="quiz-writing-score" aria-live="polite">Writing match: {score}/100 · 60 needed to count correct</p>}
      {submitted && score >= writingQuizPassScore && <ConfettiBurst />}
    </div>
  )
}

function LetterWritingBox({ letter }) {
  const canvasRef = useRef(null)
  const drawing = useCanvasDrawing({
    canvasRef,
    lineWidth: 6,
    color: defaultPenColor,
    onStrokeEnd: () => {},
  })

  return (
    <div className="letter-writing-cell">
      <div className="letter-writing-box">
        <canvas
          ref={canvasRef}
          width="120"
          height="120"
          role="img"
          aria-label={`Write ${letter.glyph} in the box`}
          {...drawing}
        />
      </div>
    </div>
  )
}

function LetterWritingPractice({ letters }) {
  const [clearKey, setClearKey] = useState(0)

  return (
    <div className="letter-writing-practice">
      <p className="quiz-prompt">Write the letters from memory, one in each box · ஒவ்வொரு பெட்டியிலும் எழுத்துகளை நினைவிலிருந்து எழுதுங்கள்.</p>
      <div className="letter-writing-grid">
        {letters.map((letter) => (
          <LetterWritingBox key={`${clearKey}-${letter.id}`} letter={letter} />
        ))}
      </div>
      <div className="letter-writing-actions">
        <button type="button" className="clear-button" onClick={() => setClearKey((key) => key + 1)}>
          Clear all · அனைத்தையும் அழி
        </button>
      </div>
    </div>
  )
}

function App() {
  const [activeCategoryId, setActiveCategoryId] = useState('uyir')
  const [activeLetterId, setActiveLetterId] = useState('a')
  const [view, setView] = useState('learn')
  const [completedLessons, setCompletedLessons] = useState(readCompletedLessons)
  const [audioError, setAudioError] = useState('')
  const [soundPulse, setSoundPulse] = useState(0)
  const [isAutoPlaying, setIsAutoPlaying] = useState(false)
  const audioRef = useRef(null)
  const [bestScore, setBestScore] = useState(() => readScore('tamil-best-score-uyir'))
  const [quiz, setQuiz] = useState(() => makeQuiz(categories[0].letters))

  const category = categories.find((item) => item.id === activeCategoryId)
  const activeLetter = category.letters.find((letter) => letter.id === activeLetterId)
  const activeLetterIndex = category.letters.findIndex((letter) => letter.id === activeLetterId)
  const question = quiz?.questions[quiz.questionIndex]

  function playAudio(letter) {
    setAudioError('')

    const audio = audioRef.current
    audio.pause()
    audio.src = `${import.meta.env.BASE_URL}${audioSources[letter.id]}`
    audio.currentTime = 0
    audio.play().catch((error) => {
      if (error.name !== 'AbortError') {
        setAudioError('Could not play this letter audio. · இந்த எழுத்தின் ஒலியை இயக்க முடியவில்லை.')
        setIsAutoPlaying(false)
      }
    })
  }

  function stopAutoPlay() {
    if (isAutoPlaying) audioRef.current?.pause()
    setIsAutoPlaying(false)
  }

  function toggleAutoPlay() {
    if (isAutoPlaying) {
      stopAutoPlay()
      return
    }

    setIsAutoPlaying(true)
    playLetter(activeLetter)
  }

  function playNextAutoLetter() {
    if (!isAutoPlaying) return
    const nextLetter = category.letters[activeLetterIndex + 1]
    if (nextLetter) playLetter(nextLetter)
    else setIsAutoPlaying(false)
  }

  function playLetter(letter) {
    setActiveLetterId(letter.id)
    setSoundPulse((pulse) => pulse + 1)
    playAudio(letter)
  }

  function navigateLetter(direction) {
    const activeIndex = category.letters.findIndex((letter) => letter.id === activeLetterId)
    const nextLetter = category.letters[activeIndex + direction]
    if (nextLetter) playLetter(nextLetter)
  }

  function selectCategory(id) {
    const nextCategory = categories.find((item) => item.id === id)
    stopAutoPlay()
    setAudioError('')
    setSoundPulse(0)
    setActiveCategoryId(id)
    setActiveLetterId(nextCategory.letters[0].id)
    setBestScore(readScore(`tamil-best-score-${id}`))
    const nextQuiz = makeQuiz(nextCategory.letters, quiz.mode)
    setQuiz(nextQuiz)
    if (view === 'practice' && nextQuiz.mode === 'sound') playAudio(nextQuiz.questions[0].answer)
  }

  function selectPracticeMode(mode) {
    setAudioError('')
    const nextQuiz = makeQuiz(category.letters, mode)
    setQuiz(nextQuiz)
    if (mode === 'sound') playAudio(nextQuiz.questions[0].answer)
  }

  function openPractice() {
    stopAutoPlay()
    setView('practice')
    if (quiz.mode === 'sound' && !quiz.finished) playAudio(question.answer)
  }

  function markLessonComplete() {
    if (completedLessons.includes(category.id)) return
    const nextCompletedLessons = [...completedLessons, category.id]
    writeSetting(completedStorageKey, nextCompletedLessons.join(','))
    setCompletedLessons(nextCompletedLessons)
  }

  function answerQuestion(letter) {
    setQuiz((current) => {
      if (current.selectedId !== null) return current
      const isCorrect = letter.id === current.questions[current.questionIndex].answer.id
      return { ...current, selectedId: letter.id, correct: current.correct + Number(isCorrect) }
    })
  }

  function answerWritingScore(score) {
    setQuiz((current) => {
      if (current.selectedId !== null) return current
      const isCorrect = score >= writingQuizPassScore
      return {
        ...current,
        selectedId: isCorrect ? current.questions[current.questionIndex].answer.id : 'writing-answer',
        correct: current.correct + Number(isCorrect),
        answerScore: score,
      }
    })
  }

  function goToNextQuestion() {
    if (quiz.questionIndex === quiz.questions.length - 1) {
      const scoreKey = `tamil-best-score-${category.id}`
      const nextBestScore = Math.max(readScore(scoreKey), quiz.correct)
      writeSetting(scoreKey, String(nextBestScore))
      setBestScore(nextBestScore)
      setQuiz({ ...quiz, finished: true })
      return
    }

    setQuiz({
      ...quiz,
      questionIndex: quiz.questionIndex + 1,
      selectedId: null,
    })
    if (quiz.mode === 'sound') playAudio(quiz.questions[quiz.questionIndex + 1].answer)
  }

  function restartQuiz() {
    const nextQuiz = makeQuiz(category.letters, quiz.mode)
    setQuiz(nextQuiz)
    if (view === 'practice' && nextQuiz.mode === 'sound') playAudio(nextQuiz.questions[0].answer)
  }

  function handleCategoryKeyDown(event, index) {
    let nextIndex
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % categories.length
    else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + categories.length) % categories.length
    else if (event.key === 'Home') nextIndex = 0
    else if (event.key === 'End') nextIndex = categories.length - 1
    else return

    event.preventDefault()
    const nextCategory = categories[nextIndex]
    selectCategory(nextCategory.id)
    document.getElementById(`tab-${nextCategory.id}`).focus()
  }

  return (
    <div className="app-shell">
      <audio
        ref={audioRef}
        preload="none"
        onEnded={playNextAutoLetter}
        onError={() => {
          setAudioError('Could not load this letter audio. · இந்த எழுத்தின் ஒலியை ஏற்ற முடியவில்லை.')
          setIsAutoPlaying(false)
        }}
      />
      <header className="site-header">
        <a className="brand" href="#top" onClick={() => {
          stopAutoPlay()
          setView('learn')
        }}>
          <span className="brand-mark" lang="ta">அ</span>
          <span>
            <strong>தமிழ் / Tamil</strong>
            <small>Learn at your own pace</small>
          </span>
        </a>
        <nav className="main-nav" aria-label="Main navigation">
          <button
            className={view === 'learn' ? 'nav-link active' : 'nav-link'}
            type="button"
            onClick={() => {
              stopAutoPlay()
              setView('learn')
            }}
          >
            Learn <span lang="ta">கற்க</span>
          </button>
          <button
            className={view === 'write' ? 'nav-link active' : 'nav-link'}
            type="button"
            onClick={() => {
              stopAutoPlay()
              setView('write')
            }}
          >
            Write <span lang="ta">எழுது</span>
          </button>
          <button
            className={view === 'practice' ? 'nav-link active' : 'nav-link'}
            type="button"
            onClick={openPractice}
          >
            Practice <span lang="ta">பயிற்சி</span>
          </button>
        </nav>
        <div className="offline-label">
          <span className="status-dot" />
          Offline after first visit
        </div>
      </header>

      <main id="top">
        <section className="lesson-section" id="lesson">
          <div className="section-heading">
            <div>
              <p className="eyebrow">THE LETTERS · எழுத்துகள்</p>
              <p>
                {view === 'learn'
                  ? 'Choose a group, then tap any letter to explore it. · ஒரு குழுவைத் தேர்ந்தெடுத்து எழுத்துகளைப் பாருங்கள்.'
                  : view === 'write'
                    ? 'Pick a letter, trace it, and follow the steps. · எழுத்தைத் தேர்ந்தெடுத்து, தடவி எழுதி, படிகளைப் பின்பற்றுங்கள்.'
                    : 'Choose a fun activity and try some letters. · ஒரு விளையாட்டைத் தேர்ந்தெடுத்து எழுத்துகளைப் பயிற்சி செய்யுங்கள்.'}
              </p>
            </div>
            <div className="mode-switch" role="group" aria-label="Learning activity">
              <button type="button" aria-pressed={view === 'learn'} className={view === 'learn' ? 'mode-button selected' : 'mode-button'} onClick={() => setView('learn')}>
                Learn · கற்க
              </button>
              <button type="button" aria-pressed={view === 'write'} className={view === 'write' ? 'mode-button selected' : 'mode-button'} onClick={() => setView('write')}>
                Write · எழுது
              </button>
              <button type="button" aria-pressed={view === 'practice'} className={view === 'practice' ? 'mode-button selected' : 'mode-button'} onClick={openPractice}>
                Practice · பயிற்சி <span aria-hidden="true">↗</span>
              </button>
            </div>
          </div>

          <div className="category-tabs" role="tablist" aria-label="Tamil letter groups">
            {categories.map((item, index) => (
              <button
                key={item.id}
                id={`tab-${item.id}`}
                type="button"
                role="tab"
                aria-selected={activeCategoryId === item.id}
                aria-controls={activeCategoryId === item.id ? `panel-${item.id}` : undefined}
                tabIndex={activeCategoryId === item.id ? 0 : -1}
                className={activeCategoryId === item.id ? 'category-tab selected' : 'category-tab'}
                onClick={() => selectCategory(item.id)}
                onKeyDown={(event) => handleCategoryKeyDown(event, index)}
              >
                <span className="tab-symbol" lang="ta">{item.letters[0].glyph}</span>
                <span className="tab-copy">
                  <strong>{item.title}</strong>
                  <small lang="ta">{item.tamilTitle}</small>
                </span>
                <span className="tab-count">{item.letters.length}</span>
              </button>
            ))}
          </div>

          {view !== 'practice' ? (
            <div
              key={`${view}-${category.id}`}
              className={view === 'write' ? 'learning-panel write-panel' : 'learning-panel'}
              id={`panel-${category.id}`}
              role="tabpanel"
              aria-labelledby={`tab-${category.id}`}
            >
              <div className="letter-browser">
                <div className="lesson-intro">
                  <span className="lesson-step">LESSON {category.step} · பாடம்</span>
                  <h3>{category.title} <span lang="ta">{category.tamilTitle}</span></h3>
                  <p>{category.description}</p>
                  <p className="lesson-tamil" lang="ta">{category.tamilDescription}</p>
                </div>
                <div className={`letter-grid ${category.id}`} aria-label={`${category.title} letters`}>
                  {category.letters.map((letter, index) => {
                    const isActive = activeLetter.id === letter.id
                    return (
                      <button
                        className={isActive ? 'letter-tile selected' : 'letter-tile'}
                        key={letter.id}
                        onClick={() => playLetter(letter)}
                        aria-label={`${letter.glyph}, ${letter.roman}, play pronunciation`}
                        aria-pressed={isActive}
                      >
                        {isActive && soundPulse > 0 && <span className="tile-ripple" key={soundPulse} aria-hidden="true" />}
                        <span className="tile-index">{String(index + 1).padStart(2, '0')}</span>
                        <span className="tile-glyph" lang="ta">{letter.glyph}</span>
                        <span className="tile-sound">{letter.roman}</span>
                      </button>
                    )
                  })}
                </div>
                {view === 'learn' && (
                  <div className="letter-navigation" aria-label="Navigate letters">
                    <button type="button" className="clear-button" onClick={() => navigateLetter(-1)} disabled={activeLetterIndex === 0}>
                      ← Previous · முன்னது
                    </button>
                    <button type="button" className="clear-button" onClick={() => navigateLetter(1)} disabled={activeLetterIndex === category.letters.length - 1}>
                      Next · அடுத்து →
                    </button>
                    <button type="button" className="clear-button" onClick={toggleAutoPlay} aria-pressed={isAutoPlaying}>
                      {isAutoPlaying ? 'Stop · நிறுத்து' : 'Auto play · தானியங்கு'}
                    </button>
                  </div>
                )}
                <div className={audioError ? 'audio-hint error' : 'audio-hint'} aria-live="polite">
                  <span>{audioError || 'Choose a letter to hear its pronunciation. · எழுத்தின் ஒலியைக் கேட்கத் தேர்ந்தெடுக்கவும்.'}</span>
                  {audioError && (
                    <button type="button" className="clear-button" onClick={() => playAudio(activeLetter)}>
                      Try again · <span lang="ta">மீண்டும் முயற்சி</span>
                    </button>
                  )}
                </div>
              </div>

              {view === 'write' ? (
                <aside className="letter-detail write-detail" aria-live="polite">
                  <div className="detail-topline">
                    <span>WRITE IT · எழுதிப் பழகு</span>
                    <span className="detail-index">
                      {String(category.letters.findIndex((item) => item.id === activeLetter.id) + 1).padStart(2, '0')}
                      <span> / {String(category.letters.length).padStart(2, '0')}</span>
                    </span>
                  </div>
                  <p className="write-letter-name">
                    <strong lang="ta">{activeLetter.glyph}</strong> {activeLetter.title} · {activeLetter.roman}
                  </p>
                  <TraceCanvas
                    key={activeLetter.id}
                    glyph={activeLetter.glyph}
                    onPrevious={() => navigateLetter(-1)}
                    onNext={() => navigateLetter(1)}
                    hasPrevious={activeLetterIndex > 0}
                    hasNext={activeLetterIndex < category.letters.length - 1}
                  />
                  <ol className="write-steps">
                    {writingSteps[activeLetter.id].en.map((step, index) => (
                      <li key={step}>
                        <span>{step}</span>
                        <span className="step-tamil" lang="ta">{writingSteps[activeLetter.id].ta[index]}</span>
                      </li>
                    ))}
                  </ol>
                </aside>
              ) : (
                <aside className="letter-detail" aria-live="polite">
                  <div className="detail-topline">
                    <span>LETTER SPOTLIGHT · எழுத்து</span>
                    <span className="detail-index">
                      {String(category.letters.findIndex((item) => item.id === activeLetter.id) + 1).padStart(2, '0')}
                      <span> / {String(category.letters.length).padStart(2, '0')}</span>
                    </span>
                  </div>
                  <div className="detail-glyph" key={activeLetter.id} lang="ta">{activeLetter.glyph}</div>
                  <p className="detail-pronunciation">{activeLetter.roman}</p>
                  <h4>{activeLetter.title}</h4>
                  <p className="detail-tamil" lang="ta">{activeLetter.tamilTitle}</p>
                  <div className="sound-tip">
                    <span className="tip-icon" aria-hidden="true">↗</span>
                    <div>
                      <strong>Try this sound · ஒலித்துப் பாருங்கள்</strong>
                      <p>{activeLetter.tip}</p>
                    </div>
                  </div>
                  <button
                    className={completedLessons.includes(category.id) ? 'complete-button completed' : 'complete-button'}
                    onClick={markLessonComplete}
                    disabled={completedLessons.includes(category.id)}
                  >
                    {completedLessons.includes(category.id)
                      ? 'Lesson completed · பாடம் நிறைவு ✓'
                      : 'Mark lesson complete · பாடத்தை நிறைவு செய்க'}
                  </button>
                </aside>
              )}
            </div>
          ) : (
            <div
              key={`${view}-${category.id}`}
              className="quiz-panel"
              id={`panel-${category.id}`}
              role="tabpanel"
              aria-labelledby={`tab-${category.id}`}
            >
              <div className="quiz-modes" role="group" aria-label="Choose a practice activity">
                {practiceModes.map((mode) => (
                  <button
                    key={mode.id}
                    className={quiz.mode === mode.id ? 'quiz-mode selected' : 'quiz-mode'}
                    type="button"
                    aria-pressed={quiz.mode === mode.id}
                    onClick={() => selectPracticeMode(mode.id)}
                  >
                    <span>{mode.title}</span>
                    <small lang="ta">{mode.tamilTitle}</small>
                  </button>
                ))}
              </div>
              {quiz.mode === 'write' ? (
                <div className="quiz-main letter-writing-main" key={`${quiz.mode}-${category.id}`}>
                  <LetterWritingPractice letters={category.letters} />
                </div>
              ) : !quiz.finished ? (
                <>
                  <div className="quiz-main" key={`${quiz.mode}-${quiz.questionIndex}`}>
                    <div className="quiz-progress-row">
                      <span>TRY {String(quiz.questionIndex + 1).padStart(2, '0')} · முயற்சி <span className="muted">/ 05</span></span>
                      <span>{quiz.correct} correct · சரி</span>
                    </div>
                    <div className="quiz-track">
                      <span style={{ transform: `scaleX(${(quiz.questionIndex + 1) / quiz.questions.length})` }} />
                    </div>
                    <p className="quiz-prompt">
                      {quiz.mode === 'sound'
                        ? 'Listen, then choose the letter. · கேட்டு எழுத்தைத் தேர்ந்தெடு.'
                        : quiz.mode === 'sequence'
                          ? 'Which letter is missing? · விடுபட்ட எழுத்து எது?'
                          : 'Find the same letter. · அதே எழுத்தைக் கண்டுபிடி.'}
                    </p>
                    {quiz.mode === 'sound' ? (
                      <>
                        <button className="quiz-listen-button" type="button" onClick={() => playAudio(question.answer)}>
                          <span aria-hidden="true">♫</span> Listen again · மீண்டும் கேள்
                        </button>
                        {audioError && (
                          <div className="quiz-audio-error" role="status">
                            <span>{audioError}</span>
                            <button type="button" className="clear-button" onClick={() => playAudio(question.answer)}>
                              Try again · <span lang="ta">மீண்டும் முயற்சி</span>
                            </button>
                          </div>
                        )}
                      </>
                    ) : quiz.mode === 'sequence' ? (
                      <>
                        <div className="quiz-sequence" lang="ta" aria-label="Complete the sequence by writing the missing letter">
                          <span>{question.before.glyph}</span>
                          <span className="quiz-gap" aria-label="missing letter">?</span>
                          <span>{question.after.glyph}</span>
                        </div>
                        <QuizWritingAnswer
                          key={question.answer.id}
                          glyph={question.answer.glyph}
                          onSubmit={answerWritingScore}
                        />
                      </>
                    ) : (
                      <p className="quiz-match-target" lang="ta">{question.answer.glyph}</p>
                    )}
                    {quiz.mode !== 'sequence' && (
                      <div className="quiz-options">
                        {question.options.map((letter) => (
                          <button
                            key={letter.id}
                            className={[
                              'quiz-option',
                              quiz.selectedId === letter.id && letter.id === question.answer.id ? 'correct' : '',
                              quiz.selectedId === letter.id && letter.id !== question.answer.id ? 'incorrect' : '',
                              quiz.selectedId !== null && letter.id === question.answer.id ? 'reveal-correct' : '',
                            ].filter(Boolean).join(' ')}
                            onClick={() => answerQuestion(letter)}
                            disabled={quiz.selectedId !== null}
                            aria-label={`Choose ${letter.glyph}`}
                            lang="ta"
                          >
                            {letter.glyph}
                          </button>
                        ))}
                        {quiz.selectedId === question.answer.id && <ConfettiBurst />}
                      </div>
                    )}
                    {quiz.selectedId !== null && (
                      <div className={quiz.selectedId === question.answer.id ? 'answer-feedback right' : 'answer-feedback'}>
                        <span aria-hidden="true">{quiz.selectedId === question.answer.id ? '✓' : '↗'}</span>
                        {quiz.selectedId === question.answer.id
                          ? 'Lovely! That’s the one. · மிக நன்று! இதுதான்.'
                          : `The answer is ${question.answer.glyph} (${question.answer.roman}). · சரியான விடை`}
                      </div>
                    )}
                    {quiz.selectedId !== null && (
                      <button className="primary-button next-question" onClick={goToNextQuestion}>
                        {quiz.questionIndex === quiz.questions.length - 1
                          ? 'See your result · முடிவைப் பார்க்க'
                          : 'Next question · அடுத்த கேள்வி'}
                        <span aria-hidden="true">→</span>
                      </button>
                    )}
                  </div>
                  <aside className="quiz-side-card">
                    <span className="quiz-side-icon" aria-hidden="true">✳</span>
                    <p className="eyebrow">YOU CAN DO IT</p>
                    <h3>There’s no rush.</h3>
                    <p>
                      {quiz.mode === 'sound'
                        ? 'Listen as many times as you like, then pick a letter. No timer!'
                        : quiz.mode === 'sequence'
                          ? 'Look at the letters before and after the blank. Take your time—no timer!'
                          : 'Look carefully and tap the letter that looks the same. No timer!'}
                    </p>
                    <div className="best-score">
                      <span>PERSONAL BEST · சிறந்த மதிப்பெண்</span>
                      <strong>{bestScore}<small> / 5</small></strong>
                    </div>
                  </aside>
                </>
              ) : (
                <div className="quiz-result">
                  <span className="result-mark" aria-hidden="true">{quiz.correct === 5 ? '✳' : '✓'}</span>
                  <p className="eyebrow">PRACTICE COMPLETE · பயிற்சி நிறைவு</p>
                  <h3>{quiz.correct} <span>/ 5</span></h3>
                  <p>
                    You got {quiz.correct} out of 5. Every try helps these sounds feel more familiar.
                    <br />
                    5 கேள்விகளில் {quiz.correct} சரி. ஒவ்வொரு முயற்சியும் ஒலிகளை நினைவில் கொள்ள உதவும்.
                  </p>
                  <button className="primary-button" onClick={restartQuiz}>
                    Try another round · மீண்டும் முயற்சி <span aria-hidden="true">↻</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </section>

        <footer className="site-footer">
          <span lang="ta">அகரம்</span>
          <p>Made for curious minds, wherever you are.</p>
          <p lang="ta">தமிழ் வாழ்க</p>
          <a className="audio-credits" href={`${import.meta.env.BASE_URL}audio/ATTRIBUTION.md`} target="_blank" rel="noreferrer">
            Audio credits
          </a>
        </footer>
      </main>
    </div>
  )
}

export default App
