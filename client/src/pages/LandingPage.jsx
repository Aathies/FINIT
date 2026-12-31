import { useState } from 'react'
import {
  motion,
  useMotionValue,
  useSpring,
  useTransform,
} from 'framer-motion'
import {
  ArrowDownRight,
  ArrowRight,
  BrainCircuit,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock3,
  ListChecks,
  Mail,
  Menu,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
  X,
} from 'lucide-react'
import { Link } from 'react-router-dom'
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
    title: 'Turn a goal into a clear next step.',
    description:
      'The planned Gemini workflow returns structured task titles and dates for you to review.',
    icon: Sparkles,
    className: 'feature-card--plan',
    badge: 'CORE FEATURE',
  },
  {
    eyebrow: '02 / FOCUS',
    title: 'See your tasks by day.',
    description:
      'Work from a date-based list, check off completed tasks, and edit or remove them as plans change.',
    icon: ListChecks,
    className: 'feature-card--tasks',
    badge: 'CORE FEATURE',
  },
  {
    eyebrow: '03 / PROGRESS',
    title: 'Know how far you have come.',
    description:
      'Each goal gets a progress bar based on its completed tasks—not a made-up dashboard number.',
    icon: TrendingUp,
    className: 'feature-card--progress',
    badge: 'CORE FEATURE',
  },
  {
    eyebrow: '04 / REMEMBER',
    title: 'A gentle nudge on due days.',
    description:
      'The planned daily reminder uses node-cron and Nodemailer to email tasks due that day.',
    icon: Mail,
    className: 'feature-card--reminders',
    badge: 'CORE FEATURE',
  },
  {
    eyebrow: 'BONUS / REPLAN',
    title: 'Adjust the plan, together.',
    description:
      'AI re-planning is a planned bonus. You review proposed changes; saved tasks are never silently moved.',
    icon: BrainCircuit,
    className: 'feature-card--replan',
    badge: 'PLANNED BONUS',
  },
  {
    eyebrow: 'BONUS / EXPORT',
    title: 'Take your schedule with you.',
    description:
      'Calendar export is a planned .ics download. No calendar provider is connected in this preview.',
    icon: CalendarDays,
    className: 'feature-card--calendar',
    badge: 'PLANNED BONUS',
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
  const pointerX = useMotionValue(0)
  const pointerY = useMotionValue(0)
  const springX = useSpring(pointerX, { stiffness: 90, damping: 22 })
  const springY = useSpring(pointerY, { stiffness: 90, damping: 22 })
  const rotateX = useTransform(springY, [-1, 1], [7, -7])
  const rotateY = useTransform(springX, [-1, 1], [-9, 9])

  function handlePointerMove(event) {
    if (event.pointerType === 'touch') return

    const bounds = event.currentTarget.getBoundingClientRect()
    pointerX.set(((event.clientX - bounds.left) / bounds.width - 0.5) * 2)
    pointerY.set(((event.clientY - bounds.top) / bounds.height - 0.5) * 2)
  }

  function resetPointer() {
    pointerX.set(0)
    pointerY.set(0)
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
      <motion.div
        className="vortex"
        style={{ rotateX, rotateY }}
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
      </motion.div>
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
  const closeMenu = () => setMenuOpen(false)

  return (
    <header className="site-header">
      <div className="site-header__inner">
        <Link
          aria-label="TaskPilot home"
          className="site-brand"
          onClick={closeMenu}
          to="/"
        >
          <span aria-hidden="true" className="site-brand__mark">
            <Sparkles />
          </span>
          <span className="site-brand__wordmark">
            <strong>taskpilot</strong>
            <span>by FINIT</span>
          </span>
        </Link>

        <button
          aria-controls="site-navigation"
          aria-expanded={menuOpen}
          aria-label={menuOpen ? 'Close menu' : 'Open menu'}
          className="site-menu-toggle"
          onClick={() => setMenuOpen((isOpen) => !isOpen)}
          type="button"
        >
          {menuOpen ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
        </button>

        <div
          className={`site-header__panel${menuOpen ? ' is-open' : ''}`}
          id="site-navigation"
        >
          <nav aria-label="Main navigation" className="site-nav">
            <a href="#features" onClick={closeMenu}>
              Features
            </a>
            <a href="#how-it-works" onClick={closeMenu}>
              How it works
            </a>
            <a href="#sandbox" onClick={closeMenu}>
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
                <a className="button button--primary button--lg" href="#sandbox">
                  Try the goal sandbox
                  <ArrowRight aria-hidden="true" />
                </a>
                <a className="landing-text-link" href="#how-it-works">
                  See how it works
                  <ArrowDownRight aria-hidden="true" />
                </a>
              </div>
              <p className="landing-hero__note">
                <ShieldCheck aria-hidden="true" />
                A local preview—no account or external service connected.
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
                Thoughtful tools for the everyday work of making progress.
                Core features first; helpful extras when you need them.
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
              Product integrations shown here are planned. This preview does
              not connect to Gemini, email, a calendar provider, or a database.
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
                Try the local sandbox. Pick a preset or write your own goal,
                then check off a few sample steps.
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
                Here is the planned Gemini workflow for the real product. The
                sandbox above is separate and uses local sample tasks.
              </p>
              <div className="workflow-callout">
                <BrainCircuit aria-hidden="true" />
                <p>
                  A structured function call—not an unreviewed block of
                  generated text.
                </p>
              </div>
            </div>
            <ol className="workflow-steps">
              <li className="workflow-step">
                <span className="workflow-step__number">01</span>
                <div>
                  <h3>Share a goal and today&apos;s date</h3>
                  <p>
                    The authenticated backend receives the goal and current date.
                  </p>
                </div>
                <Target aria-hidden="true" />
              </li>
              <li className="workflow-step">
                <span className="workflow-step__number">02</span>
                <div>
                  <h3>Gemini returns structured tasks</h3>
                  <p>
                    The backend asks Gemini to call{' '}
                    <code>create_tasks</code> with task titles and dates.
                  </p>
                </div>
                <Sparkles aria-hidden="true" />
              </li>
              <li className="workflow-step">
                <span className="workflow-step__number">03</span>
                <div>
                  <h3>Validate, review, and refine</h3>
                  <p>
                    The backend validates the arguments. You can review and edit
                    the proposed plan before saving.
                  </p>
                </div>
                <CheckCircle2 aria-hidden="true" />
              </li>
              <li className="workflow-step">
                <span className="workflow-step__number">04</span>
                <div>
                  <h3>Save the approved plan</h3>
                  <p>
                    Approved tasks are stored in MongoDB and returned to the
                    frontend to display.
                  </p>
                </div>
                <ListChecks aria-hidden="true" />
              </li>
            </ol>
          </div>
          <div aria-hidden="true" className="workflow-footnote">
            <Clock3 />
            Planned integration · not connected in this preview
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
                Try a sample plan now, or explore the account flow as it takes
                shape.
              </p>
              <div className="closing-card__actions">
                <a className="button button--primary button--lg" href="#sandbox">
                  Build a sample plan <ArrowRight aria-hidden="true" />
                </a>
                <Link className="button button--secondary button--lg" to="/signup">
                  Explore sign up <ArrowRight aria-hidden="true" />
                </Link>
              </div>
              <span className="closing-card__note">
                Sign up currently opens a clearly labeled placeholder page.
              </span>
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="landing-shell site-footer__inner">
          <Link aria-label="TaskPilot home" className="site-brand" to="/">
            <span aria-hidden="true" className="site-brand__mark">
              <Sparkles />
            </span>
            <span className="site-brand__wordmark">
              <strong>taskpilot</strong>
              <span>by FINIT</span>
            </span>
          </Link>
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
