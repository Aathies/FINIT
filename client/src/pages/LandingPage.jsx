import { useEffect, useRef, useState } from 'react'
import {
  ArrowDownRight,
  ArrowRight,
  BrainCircuit,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock3,
  ListChecks,
  Menu,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
  X,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import BrandLockup from '../components/common/BrandLockup.jsx'
import './LandingPage.css'

const PRESETS = [
  {
    goal: 'Build a daily reading habit',
    tasks: [
      'Choose a book for this month',
      'Set a 20-minute reading window',
      'Read the first chapter',
      'Log your first week',
      'Review your reading rhythm',
    ],
  },
  {
    goal: 'Train for my first 5K',
    tasks: [
      'Choose a comfortable pair of running shoes',
      'Schedule your first run-walk session',
      'Complete a relaxed 20-minute workout',
      'Add one easy session to your week',
      'Review how your training feels',
    ],
  },
  {
    goal: 'Launch a personal portfolio',
    tasks: [
      'Choose three projects to feature',
      'Write a short introduction',
      'Sketch the homepage sections',
      'Build the first project page',
      'Review the site on mobile',
    ],
  },
]

const FEATURE_CARDS = [
  {
    eyebrow: '01 / PLAN',
    title: 'Turn a goal into a practical plan.',
    description:
      'Use AI to build a practical schedule around the goal you actually have.',
    icon: Sparkles,
    className: 'feature-card--plan',
    badge: 'CORE FEATURE',
  },
  {
    eyebrow: '02 / CUSTOMIZE',
    title: 'Make the plan yours.',
    description:
      'Set an exact task count, name important steps, and keep them in the positions you choose.',
    icon: ListChecks,
    className: 'feature-card--tasks',
    badge: 'CORE FEATURE',
  },
  {
    eyebrow: '03 / ADJUST',
    title: 'Review changes before they happen.',
    description:
      'Preview task updates, removals, additions, and reschedules. Nothing changes until you approve it.',
    icon: TrendingUp,
    className: 'feature-card--progress',
    badge: 'CORE FEATURE',
  },
  {
    eyebrow: '04 / RECOVER',
    title: 'Get back on track without guilt.',
    description:
      'See overdue work in context and reschedule or complete it without losing goal progress.',
    icon: Clock3,
    className: 'feature-card--reminders',
    badge: 'PRODUCTIVITY',
  },
  {
    eyebrow: '05 / PROGRESS',
    title: 'See progress across every task.',
    description:
      'Goal progress includes completed tasks regardless of their due dates—even when a goal is overdue.',
    icon: BrainCircuit,
    className: 'feature-card--replan',
    badge: 'ALWAYS CURRENT',
  },
  {
    eyebrow: '06 / FOCUS',
    title: 'Keep today’s next step in view.',
    description:
      'A clear dashboard brings goals, due-today work, upcoming tasks, and overdue recovery together.',
    icon: CalendarDays,
    className: 'feature-card--calendar',
    badge: 'ONE WORKSPACE',
  },
]

const DEFAULT_TASKS = PRESETS[0].tasks

function formatLocalDate(date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}

function formatTaskDate(dateValue) {
  const [year, month, day] = dateValue.split('-').map(Number)
  const date = new Date(year, month - 1, day)

  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
  }).format(date)
}

function createSampleTasks(titles) {
  const today = new Date()

  return titles.map((title, index) => {
    const dueDate = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate() + index + 1,
    )

    return {
      id: `${formatLocalDate(today)}-${index}`,
      title,
      dueDate: formatLocalDate(dueDate),
      completed: false,
    }
  })
}

function createCustomTasks(goal) {
  return [
    'Describe what success looks like',
    'Choose one small first step',
    'Set aside time to begin',
    'Complete your first milestone',
    `Review your progress on “${goal}”`,
  ]
}

function NeuralVortex() {
  const vortexRef = useRef(null)

  function handlePointerMove(event) {
    if (
      event.pointerType === 'touch' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return
    }

    const bounds = event.currentTarget.getBoundingClientRect()
    if (!bounds.width || !bounds.height) {
      return
    }
    const pointerX = ((event.clientX - bounds.left) / bounds.width - 0.5) * 2
    const pointerY = ((event.clientY - bounds.top) / bounds.height - 0.5) * 2
    vortexRef.current?.style.setProperty('--vortex-rotate-x', `${-7 * pointerY}deg`)
    vortexRef.current?.style.setProperty('--vortex-rotate-y', `${9 * pointerX}deg`)
  }

  function resetPointer() {
    vortexRef.current?.style.setProperty('--vortex-rotate-x', '0deg')
    vortexRef.current?.style.setProperty('--vortex-rotate-y', '0deg')
  }

  return (
    <div
      aria-label="Animated neural vortex illustration"
      className="vortex-stage"
      onPointerLeave={resetPointer}
      onPointerMove={handlePointerMove}
      role="img"
    >
      <div aria-hidden="true" className="vortex-stage__glow" />
      <svg
        aria-hidden="true"
        className="vortex-network"
        focusable="false"
        viewBox="0 0 600 600"
      >
        <defs>
          <linearGradient id="vortex-line" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0" stopColor="#8580ff" stopOpacity=".08" />
            <stop offset=".5" stopColor="#a6a2ff" stopOpacity=".48" />
            <stop offset="1" stopColor="#77c9f2" stopOpacity=".12" />
          </linearGradient>
        </defs>
        <g className="vortex-network__links" fill="none" stroke="url(#vortex-line)">
          <path d="M92 187 177 112 259 160 367 99 480 179 415 270 510 360 402 438 300 490 191 410 87 350 177 270 92 187Z" />
          <path d="m177 112 0 158 82-110 106-61-4 171 119-91M87 350l90-80 125 220 100-52-102-168-123 60 15 140M259 160l143 110 108 90M177 270l190-171" />
          <path d="m92 187 167 273 143-190-225 0 303 90M191 410l211-140 78-91" />
        </g>
        <g className="vortex-network__nodes">
          <circle cx="92" cy="187" r="4" />
          <circle cx="177" cy="112" r="3" />
          <circle cx="259" cy="160" r="5" />
          <circle cx="367" cy="99" r="3" />
          <circle cx="480" cy="179" r="4" />
          <circle cx="177" cy="270" r="4" />
          <circle cx="415" cy="270" r="5" />
          <circle cx="87" cy="350" r="3" />
          <circle cx="191" cy="410" r="4" />
          <circle cx="402" cy="438" r="3" />
          <circle cx="510" cy="360" r="4" />
          <circle cx="300" cy="490" r="3" />
        </g>
      </svg>
      <div
        className="vortex"
        ref={vortexRef}
      >
        <div className="vortex__orbit vortex__orbit--outer">
          <span className="vortex__node vortex__node--mint" />
        </div>
        <div className="vortex__orbit vortex__orbit--middle">
          <span className="vortex__node vortex__node--violet" />
        </div>
        <div className="vortex__orbit vortex__orbit--inner">
          <span className="vortex__node vortex__node--blue" />
        </div>
        <div className="vortex__core">
          <span className="vortex__core-halo" />
          <Sparkles aria-hidden="true" />
        </div>
        <span className="vortex__trace vortex__trace--one" />
        <span className="vortex__trace vortex__trace--two" />
        <span className="vortex__trace vortex__trace--three" />
      </div>
      <div aria-hidden="true" className="vortex-label vortex-label--top">
        <span className="vortex-label__dot" />
        GOAL IN
        <strong>One clear intention</strong>
      </div>
      <div aria-hidden="true" className="vortex-label vortex-label--bottom">
        <span className="vortex-label__dot vortex-label__dot--mint" />
        NEXT STEP
        <strong>Progress, at your pace</strong>
      </div>
      <span className="vortex-caption">A thoughtful plan starts with you</span>
    </div>
  )
}

function SiteHeader() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [activeSection, setActiveSection] = useState(() => window.location.hash)
  const menuToggleRef = useRef(null)
  const closeMenu = () => setMenuOpen(false)

  useEffect(() => {
    function updateActiveSection() {
      setActiveSection(window.location.hash)
    }

    window.addEventListener('hashchange', updateActiveSection)
    return () => window.removeEventListener('hashchange', updateActiveSection)
  }, [])

  useEffect(() => {
    if (!menuOpen) {
      return undefined
    }

    function closeMenuOnEscape(event) {
      if (event.key === 'Escape') {
        closeMenu()
        menuToggleRef.current?.focus()
      }
    }

    document.addEventListener('keydown', closeMenuOnEscape)
    return () => document.removeEventListener('keydown', closeMenuOnEscape)
  }, [menuOpen])

  return (
    <header className="site-header">
      <div className="site-header__inner glass-navbar-surface">
        <BrandLockup
          ariaLabel="FINIT home"
          className="site-brand"
          markClassName="site-brand__mark"
          onClick={closeMenu}
          textClassName="site-brand__wordmark"
          to="/"
        />

        <button
          aria-controls="site-navigation"
          aria-expanded={menuOpen}
          aria-label={menuOpen ? 'Close menu' : 'Open menu'}
          className="site-menu-toggle glass-navbar-pill"
          onClick={() => setMenuOpen((isOpen) => !isOpen)}
          ref={menuToggleRef}
          type="button"
        >
          {menuOpen ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
        </button>

        <div
          className={`site-header__panel glass-navbar-dropdown${menuOpen ? ' is-open' : ''}`}
          id="site-navigation"
        >
          <nav
            aria-label="Main navigation"
            className="site-nav glass-navbar-pill"
          >
            <a
              aria-current={activeSection === '#features' ? 'location' : undefined}
              className={activeSection === '#features' ? 'is-active' : ''}
              href="#features"
              onClick={() => {
                setActiveSection('#features')
                closeMenu()
              }}
            >
              Features
            </a>
            <a
              aria-current={
                activeSection === '#how-it-works' ? 'location' : undefined
              }
              className={activeSection === '#how-it-works' ? 'is-active' : ''}
              href="#how-it-works"
              onClick={() => {
                setActiveSection('#how-it-works')
                closeMenu()
              }}
            >
              How it works
            </a>
            <a
              aria-current={activeSection === '#sandbox' ? 'location' : undefined}
              className={activeSection === '#sandbox' ? 'is-active' : ''}
              href="#sandbox"
              onClick={() => {
                setActiveSection('#sandbox')
                closeMenu()
              }}
            >
              Try the sandbox
            </a>
          </nav>
          <div className="site-header__actions">
            <Link className="site-sign-in" onClick={closeMenu} to="/login">
              Sign in
            </Link>
            <Link
              className="button button--primary button--sm"
              onClick={closeMenu}
              to="/signup"
            >
              Get started <ArrowRight aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </header>
  )
}

function GoalSandbox() {
  const [goalInput, setGoalInput] = useState(PRESETS[0].goal)
  const [activeGoal, setActiveGoal] = useState(PRESETS[0].goal)
  const [tasks, setTasks] = useState(() => createSampleTasks(DEFAULT_TASKS))
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const completedCount = tasks.filter((task) => task.completed).length
  const progress = tasks.length
    ? Math.round((completedCount / tasks.length) * 100)
    : 0

  function generatePlan(goal, titles = createCustomTasks(goal)) {
    const cleanedGoal = goal.trim()

    if (!cleanedGoal) {
      setError('Enter a goal to preview a sample plan.')
      setNotice('')
      return
    }

    setError('')
    setGoalInput(cleanedGoal)
    setActiveGoal(cleanedGoal)
    setTasks(createSampleTasks(titles))
    setNotice(
      'Sample tasks created in this page only. Nothing was sent or saved.',
    )
  }

  function handleSubmit(event) {
    event.preventDefault()
    generatePlan(goalInput)
  }

  function handlePreset(preset) {
    generatePlan(preset.goal, preset.tasks)
  }

  function toggleTask(taskId) {
    setTasks((currentTasks) =>
      currentTasks.map((task) =>
        task.id === taskId
          ? { ...task, completed: !task.completed }
          : task,
      ),
    )
    setNotice('')
  }

  return (
    <div className="sandbox-layout">
      <div className="sandbox-controls">
        <div className="sandbox-controls__intro">
          <span className="sandbox-step">01</span>
          <div>
            <h3>Start with your goal</h3>
            <p>Make it personal. Keep it simple.</p>
          </div>
        </div>
        <form className="sandbox-form" onSubmit={handleSubmit}>
          <label htmlFor="sandbox-goal">What would you like to work toward?</label>
          <textarea
            aria-describedby={error ? 'sandbox-error' : 'sandbox-help'}
            id="sandbox-goal"
            maxLength={120}
            onChange={(event) => {
              setGoalInput(event.target.value)
              setError('')
            }}
            placeholder="e.g. Build a daily reading habit"
            rows={3}
            value={goalInput}
          />
          {error ? (
            <p className="sandbox-message sandbox-message--error" id="sandbox-error" role="alert">
              {error}
            </p>
          ) : (
            <p className="sandbox-help" id="sandbox-help">
              Your idea stays in this browser preview.
            </p>
          )}
          <button className="button button--primary sandbox-submit" type="submit">
            <Sparkles aria-hidden="true" />
            Preview sample tasks
            <ArrowRight aria-hidden="true" />
          </button>
        </form>
        <div className="sandbox-presets">
          <p>Or try a sample goal</p>
          <div className="sandbox-presets__list">
            {PRESETS.map((preset) => (
              <button
                aria-pressed={activeGoal === preset.goal}
                className="preset-button"
                key={preset.goal}
                onClick={() => handlePreset(preset)}
                type="button"
              >
                <span>{preset.goal}</span>
                <ArrowDownRight aria-hidden="true" />
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="sandbox-plan">
        <div className="sandbox-plan__topline">
          <div className="sandbox-plan__label">
            <span className="sandbox-live-dot" />
            LOCAL-ONLY PREVIEW
          </div>
          <span className="sandbox-plan__not-saved">Not saved</span>
        </div>
        <div className="sandbox-plan__heading">
          <div>
            <span className="sandbox-plan__eyebrow">YOUR SAMPLE GOAL</span>
            <h3>{activeGoal}</h3>
          </div>
          <span className="sandbox-plan__icon">
            <Target aria-hidden="true" />
          </span>
        </div>
        <div className="sandbox-progress">
          <div className="sandbox-progress__labels">
            <span>Progress</span>
            <strong>{progress}%</strong>
          </div>
          <div
            aria-label={`${progress}% of sample tasks completed`}
            aria-valuemax={100}
            aria-valuemin={0}
            aria-valuenow={progress}
            className="sandbox-progress__track"
            role="progressbar"
          >
            <span style={{ width: `${progress}%` }} />
          </div>
          <p aria-live="polite" className="sandbox-progress__summary">
            {completedCount} of {tasks.length} sample tasks complete
          </p>
        </div>
        <ul aria-label="Sample tasks" className="sandbox-task-list">
          {tasks.map((task) => (
            <li
              className={`sandbox-task${task.completed ? ' is-complete' : ''}`}
              key={task.id}
            >
              <label className="sandbox-task__label">
                <input
                  checked={task.completed}
                  onChange={() => toggleTask(task.id)}
                  type="checkbox"
                />
                <span aria-hidden="true" className="sandbox-task__check">
                  <Check />
                </span>
                <span className="sandbox-task__title">{task.title}</span>
              </label>
              <time className="sandbox-task__date" dateTime={task.dueDate}>
                {formatTaskDate(task.dueDate)}
              </time>
            </li>
          ))}
        </ul>
        <p aria-live="polite" className="sandbox-plan__notice">
          {notice || 'Try checking off a task to update your progress.'}
        </p>
      </div>
    </div>
  )
}

function LandingPage() {
  return (
    <div className="landing-page">
      <SiteHeader />

      <main>
        <section aria-labelledby="hero-title" className="landing-hero">
          <div className="landing-shell landing-hero__layout">
            <div className="landing-hero__copy">
              <div className="preview-pill">
                <span className="preview-pill__sparkle">
                  <Sparkles aria-hidden="true" />
                </span>
                A calmer way to make progress
              </div>
              <h1 id="hero-title">
                Big goals.
                <br />
                <span>Small steps.</span>
                <br />
                Real momentum.
              </h1>
              <p className="landing-hero__description">
                Meet the personal productivity space that helps turn what
                matters to you into a plan you can actually follow.
              </p>
              <div className="landing-hero__actions">
                <Link className="button button--primary button--lg" to="/signup">
                  Get started
                  <ArrowRight aria-hidden="true" />
                </Link>
                <Link className="landing-text-link" to="/login">
                  Log in <ArrowRight aria-hidden="true" />
                </Link>
              </div>
              <p className="landing-hero__note">
                <ShieldCheck aria-hidden="true" />
                Your goals stay yours. Sign in to plan and track your work.
              </p>
            </div>
            <NeuralVortex />
          </div>
          <div aria-hidden="true" className="landing-hero__orbit-label">
            <span>INTENTION</span>
            <span>→</span>
            <span>PROGRESS</span>
          </div>
        </section>

        <section
          aria-labelledby="features-title"
          className="landing-section landing-features"
          id="features"
        >
          <div className="landing-shell">
            <div className="section-intro">
              <span className="section-kicker">A LITTLE MORE CLARITY</span>
              <h2 id="features-title">
                Your goals deserve
                <br />
                <span>a plan that feels possible.</span>
              </h2>
              <p>
                Planning, progress, and recovery in one focused workspace.
              </p>
            </div>
            <div className="feature-grid">
              {FEATURE_CARDS.map((feature) => {
                const Icon = feature.icon

                return (
                  <article
                    className={`feature-card ${feature.className}`}
                    key={feature.eyebrow}
                  >
                    <div className="feature-card__top">
                      <span className="feature-card__icon">
                        <Icon aria-hidden="true" />
                      </span>
                      <span className="feature-card__badge">{feature.badge}</span>
                    </div>
                    <span className="feature-card__eyebrow">{feature.eyebrow}</span>
                    <h3>{feature.title}</h3>
                    <p>{feature.description}</p>
                  </article>
                )
              })}
            </div>
            <p className="feature-disclaimer">
              The interactive sandbox below is a local demo; your account uses
              the authenticated FINIT workspace.
            </p>
          </div>
        </section>

        <section
          aria-labelledby="sandbox-title"
          className="landing-section landing-sandbox"
          id="sandbox"
        >
          <div className="landing-shell">
            <div className="section-intro section-intro--center">
              <span className="section-kicker">YOUR TURN</span>
              <h2 id="sandbox-title">
                Start with one
                <br />
                <span>thing you care about.</span>
              </h2>
              <p>
                Try the local sandbox without creating an account. Your sample
                plan stays in this browser.
              </p>
            </div>
            <GoalSandbox />
            <p className="sandbox-footnote">
              <ShieldCheck aria-hidden="true" />
              This is an interactive frontend demo only. It does not call an AI
              service, create an account, or save your data.
            </p>
          </div>
        </section>

        <section
          aria-labelledby="workflow-title"
          className="landing-section landing-workflow"
          id="how-it-works"
        >
          <div className="landing-shell workflow-layout">
            <div className="workflow-intro">
              <span className="section-kicker">BUILT AROUND YOUR INTENTION</span>
              <h2 id="workflow-title">
                AI that helps.
                <br />
                <span>You stay in control.</span>
              </h2>
              <p>
                Use AI to shape a plan, then keep control of what
                gets saved and changed.
              </p>
              <div className="workflow-callout">
                <BrainCircuit aria-hidden="true" />
                <p>
                  Structured plans and reviewed changes—not silent edits.
                </p>
              </div>
            </div>
            <ol className="workflow-steps">
              <li className="workflow-step">
                <span className="workflow-step__number">01</span>
                <div>
                  <h3>Set a goal and your constraints</h3>
                  <p>
                    Add a target date, task count, and position-specific steps.
                  </p>
                </div>
                <Target aria-hidden="true" />
              </li>
              <li className="workflow-step">
                <span className="workflow-step__number">02</span>
                <div>
                  <h3>Generate a plan</h3>
                  <p>
                    Cloudflare AI returns a structured plan that is checked
                    before any tasks are saved.
                  </p>
                </div>
                <Sparkles aria-hidden="true" />
              </li>
              <li className="workflow-step">
                <span className="workflow-step__number">03</span>
                <div>
                  <h3>Validate the complete plan</h3>
                  <p>
                    Task counts, requested positions, dates, and ownership are
                    checked before anything is saved.
                  </p>
                </div>
                <CheckCircle2 aria-hidden="true" />
              </li>
              <li className="workflow-step">
                <span className="workflow-step__number">04</span>
                <div>
                  <h3>Approve changes explicitly</h3>
                  <p>
                    Custom task-change proposals show a preview and wait for
                    your approval before applying.
                  </p>
                </div>
                <ListChecks aria-hidden="true" />
              </li>
            </ol>
          </div>
          <div aria-hidden="true" className="workflow-footnote">
            <Clock3 />
            You remain in control at every step
          </div>
        </section>

        <section aria-labelledby="closing-title" className="landing-closing">
          <div className="landing-shell">
            <div className="closing-card">
              <div aria-hidden="true" className="closing-card__glow" />
              <span className="section-kicker">A GOOD PLACE TO BEGIN</span>
              <h2 id="closing-title">
                Make space for
                <br />
                <span>your next step.</span>
              </h2>
              <p>
                Start organizing your goals, or sign in to pick up where you
                left off.
              </p>
              <div className="closing-card__actions">
                <Link className="button button--primary button--lg" to="/signup">
                  Get started <ArrowRight aria-hidden="true" />
                </Link>
                <Link className="button button--secondary button--lg" to="/login">
                  Sign in <ArrowRight aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="landing-shell site-footer__inner">
          <BrandLockup
            ariaLabel="FINIT home"
            className="site-brand"
            markClassName="site-brand__mark"
            textClassName="site-brand__wordmark"
            to="/"
          />
          <p>Small steps, meaningful progress.</p>
          <div className="site-footer__links">
            <a href="#features">Features</a>
            <Link to="/design-system">Design system</Link>
            <span>© {new Date().getFullYear()} FINIT</span>
          </div>
        </div>
      </footer>
    </div>
  )
}

export default LandingPage
