import { useCallback, useEffect, useState } from 'react'
import {
  Activity,
  ArrowRight,
  Bell,
  Check,
  CircleHelp,
  Clock3,
  MoreHorizontal,
  Plus,
  Rocket,
  Sparkles,
  Target,
  WandSparkles,
} from 'lucide-react'
import { motion, useReducedMotion } from 'framer-motion'
import { Link } from 'react-router-dom'
import Avatar from '../components/common/Avatar.jsx'
import Badge from '../components/common/Badge.jsx'
import Button from '../components/common/Button.jsx'
import Card from '../components/common/Card.jsx'
import Divider from '../components/common/Divider.jsx'
import Dropdown from '../components/common/Dropdown.jsx'
import DraggableCard from '../components/common/DraggableCard.jsx'
import EmptyState from '../components/common/EmptyState.jsx'
import ErrorState from '../components/common/ErrorState.jsx'
import { Input, Select, Textarea } from '../components/common/FormControls.jsx'
import MagneticButton from '../components/common/MagneticButton.jsx'
import Modal from '../components/common/Modal.jsx'
import PageContainer from '../components/common/PageContainer.jsx'
import ProgressBar from '../components/common/ProgressBar.jsx'
import SectionHeading from '../components/common/SectionHeading.jsx'
import Skeleton from '../components/common/Skeleton.jsx'
import TiltCard from '../components/common/TiltCard.jsx'
import Tooltip from '../components/common/Tooltip.jsx'
import {
  fadeDown,
  fadeIn,
  fadeUp,
  scaleIn,
  staggerChildren,
} from '../utils/motion.js'

const palette = [
  { label: 'Main background', token: '--color-background' },
  { label: 'Secondary background', token: '--color-surface-secondary' },
  { label: 'Card surface', token: '--color-card' },
  { label: 'Elevated surface', token: '--color-elevated' },
  { label: 'Primary accent', token: '--color-primary' },
  { label: 'Primary hover', token: '--color-primary-hover' },
  { label: 'Success', token: '--color-success' },
  { label: 'Warning', token: '--color-warning' },
  { label: 'Error', token: '--color-error' },
  { label: 'Primary text', token: '--color-text-primary' },
  { label: 'Secondary text', token: '--color-text-secondary' },
  { label: 'Muted text', token: '--color-text-muted' },
  { label: 'Subtle border', token: '--color-border' },
]

function TokenSwatch({ label, token }) {
  const [value, setValue] = useState('')

  useEffect(() => {
    setValue(getComputedStyle(document.documentElement).getPropertyValue(token).trim())
  }, [token])

  return (
    <div className="flex min-w-0 items-center gap-3 rounded-xl border border-border bg-surface-secondary p-3">
      <span
        aria-hidden="true"
        className="size-10 shrink-0 rounded-lg border border-white/10"
        style={{ backgroundColor: `var(${token})` }}
      />
      <span className="min-w-0">
        <span className="block truncate text-small font-medium text-text-primary">
          {label}
        </span>
        <code className="mono mt-1 block truncate text-[0.65rem] text-text-muted">
          {value || token}
        </code>
      </span>
    </div>
  )
}

function MotionSample({ label, variants }) {
  return (
    <motion.div
      className="rounded-xl border border-border bg-surface-secondary p-4"
      variants={variants}
    >
      <span className="text-small font-medium text-text-primary">{label}</span>
      <p className="mt-1 text-label text-text-muted">Reusable motion preset</p>
    </motion.div>
  )
}

function DesignSystemPage() {
  const [modalOpen, setModalOpen] = useState(false)
  const [notice, setNotice] = useState('')
  const reduceMotion = useReducedMotion()
  const closeModal = useCallback(() => setModalOpen(false), [])

  const dropdownItems = [
    { label: 'View weekly plan', icon: <Clock3 />, onSelect: () => setNotice('Weekly plan selected.') },
    { label: 'Open goal details', icon: <Target />, onSelect: () => setNotice('Goal details selected.') },
    { label: 'Notification settings', icon: <Bell />, onSelect: () => setNotice('Notification settings selected.') },
  ]

  return (
    <PageContainer as="main" className="pb-20">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border py-5">
        <Link aria-label="TaskPilot foundation home" className="flex items-center gap-3 no-underline" to="/">
          <span className="grid size-10 place-items-center rounded-xl border border-primary/25 bg-primary/10 text-primary-hover">
            <Target aria-hidden="true" className="size-5" />
          </span>
          <span>
            <span className="block text-sm font-semibold tracking-wide text-text-primary">
              TASKPILOT
            </span>
            <span className="mono block text-[0.65rem] text-text-muted">DESIGN SYSTEM</span>
          </span>
        </Link>
        <div className="flex items-center gap-3">
          <Badge variant="primary" withDot>Phase 3 preview</Badge>
          <Link className="button button--secondary button--sm" to="/">
            Back to foundation
          </Link>
        </div>
      </header>

      <section className="page-section pb-8">
        <div className="max-w-3xl">
          <p className="section-heading__eyebrow">Visual foundation / 01</p>
          <h1 className="text-display mt-3 font-semibold text-text-primary">
            A calmer way to make progress.
          </h1>
          <p className="mt-5 max-w-2xl text-body text-text-secondary">
            TaskPilot turns meaningful goals into clear next steps. This preview
            documents the reusable visual language behind the product.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <MagneticButton icon={<Sparkles />} iconPosition="end" ripple>
              Preview magnetic action
            </MagneticButton>
            <Badge icon={<Activity />} variant="success">Design tokens active</Badge>
          </div>
        </div>
      </section>

      <section className="page-section">
        <SectionHeading
          description="Semantic tokens keep the interface consistent and make future palette changes straightforward."
          eyebrow="01 / Color system"
          title="A focused, high-contrast palette"
        />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {palette.map((color) => (
            <TokenSwatch key={color.token} {...color} />
          ))}
        </div>
        <div className="mt-5 flex flex-wrap gap-3 text-label text-text-muted">
          <span>Spacing scale: 4px base / 8 · 12 · 16 · 20 · 32 · 48 · 96px</span>
          <span aria-hidden="true">·</span>
          <span>Surfaces: 12–20px radius</span>
          <span aria-hidden="true">·</span>
          <span>Content max width: 80rem</span>
        </div>
      </section>

      <section className="page-section">
        <SectionHeading
          description="Geist Sans leads interface text; Inter and system sans-serif fonts provide resilient fallbacks. JetBrains Mono is reserved for technical details and dates."
          eyebrow="02 / Type"
          title="Readable at every level"
        />
        <Card variant="elevated">
          <div className="grid gap-6 md:grid-cols-[1.2fr_0.8fr]">
            <div className="space-y-5">
              <div>
                <p className="mb-2 text-label text-text-muted">Display / hero</p>
                <p className="text-display font-semibold leading-none tracking-tight">
                  Make room for what matters.
                </p>
              </div>
              <div>
                <p className="mb-2 text-label text-text-muted">Page heading</p>
                <p className="text-page-title font-semibold">Your next meaningful step</p>
              </div>
              <div>
                <p className="mb-2 text-label text-text-muted">Section heading</p>
                <p className="text-section-title font-semibold">This week’s focus</p>
              </div>
              <div>
                <p className="mb-2 text-label text-text-muted">Card heading</p>
                <p className="text-card-title font-semibold">Prepare project outline</p>
              </div>
            </div>
            <div className="space-y-5 border-border md:border-l md:pl-6">
              <div>
                <p className="mb-2 text-label text-text-muted">Body / 16px</p>
                <p className="text-body text-text-primary">
                  Turn a long-term goal into a steady rhythm of focused work.
                </p>
              </div>
              <div>
                <p className="mb-2 text-label text-text-muted">Description / 14px</p>
                <p className="text-small text-text-secondary">
                  Three focused sessions remain in your plan this week.
                </p>
              </div>
              <div>
                <p className="mb-2 text-label text-text-muted">Label / metadata</p>
                <p className="text-label font-semibold uppercase tracking-wider text-text-secondary">
                  TODAY · 2 TASKS
                </p>
              </div>
              <div>
                <p className="mb-2 text-label text-text-muted">Technical / timestamp</p>
                <p className="mono text-small text-primary-hover">09:30 · 29 DEC 2026</p>
              </div>
            </div>
          </div>
        </Card>
      </section>

      <section className="page-section">
        <SectionHeading
          description="Consistent height, clear hierarchy, and intentional interaction feedback. Ripple and magnetic behavior are opt-in."
          eyebrow="03 / Actions"
          title="Buttons for clear decisions"
        />
        <Card title="Variants and states" variant="elevated">
          <div className="flex flex-wrap items-center gap-3">
            <Button icon={<Plus />}>Create goal</Button>
            <Button icon={<Check />} variant="secondary">Mark complete</Button>
            <Button icon={<ArrowRight />} iconPosition="end" variant="outline">
              View plan
            </Button>
            <Button variant="ghost">Not now</Button>
            <Button icon={<MoreHorizontal />} variant="destructive">Remove task</Button>
            <Button loading>Generating plan</Button>
            <Button disabled variant="secondary">Disabled</Button>
          </div>
          <Divider className="my-5" />
          <div className="flex flex-wrap items-center gap-3">
            <Button size="sm" variant="secondary">Compact</Button>
            <Button size="md">Default</Button>
            <Button size="lg" icon={<Rocket />}>Start a goal</Button>
            <Button aria-label="Help" icon={<CircleHelp />} size="icon" variant="outline" />
            <Button icon={<Sparkles />} ripple variant="outline">Click ripple</Button>
          </div>
        </Card>
      </section>

      <section className="page-section">
        <SectionHeading
          description="Labels, helper text, errors, focus and disabled states are built into the same accessible field primitives."
          eyebrow="04 / Forms"
          title="Inputs with useful feedback"
        />
        <Card variant="elevated">
          <div className="grid gap-5 md:grid-cols-2">
            <Input
              helperText="Choose an outcome you can make progress on."
              label="Goal title"
              placeholder="e.g. Build a daily reading habit"
            />
            <Input
              label="Password"
              placeholder="Enter a password"
              type="password"
            />
            <Input
              label="Search tasks"
              placeholder="Search your plan"
              type="search"
            />
            <Input
              error="Add a clear, specific goal title."
              label="Goal with validation"
              placeholder="A specific, measurable goal"
            />
            <Select
              helperText="You can change your focus later."
              label="Planning horizon"
              options={[
                { label: 'One week', value: 'week' },
                { label: 'One month', value: 'month' },
                { label: 'Three months', value: 'quarter' },
              ]}
            />
            <Input disabled label="Disabled field" placeholder="Unavailable right now" />
            <div className="md:col-span-2">
              <Textarea
                helperText="A little context helps shape a more useful plan."
                label="Goal context"
                placeholder="What would success look like?"
                rows={3}
              />
            </div>
          </div>
        </Card>
      </section>

      <section className="page-section">
        <SectionHeading
          description="Surface variants provide structure and depth without relying on heavy blur or decorative glow."
          eyebrow="05 / Surfaces"
          title="Cards that adapt to the content"
        />
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <Card description="A dependable base for goal and task content." title="Default surface" />
          <Card description="For focused content that needs more hierarchy." title="Elevated surface" variant="elevated" />
          <Card description="A light lift communicates that the content is actionable." title="Interactive surface" variant="interactive" />
          <Card description="A restrained translucent surface for overlays." title="Subtle glass surface" variant="glass" />
          <Card description="A quiet accent for selected or active content." title="Highlighted surface" variant="highlighted" />
          <Card description="Move your pointer across this card." title="Spotlight surface" variant="spotlight" />
        </div>
        <div className="mt-4 max-w-md">
          <TiltCard>
            <Card description="Optional, subtle 3D tilt. Reserved for selective emphasis." title="Tilt interaction" variant="elevated">
              <Badge variant="primary" withDot>Optional effect</Badge>
            </Card>
          </TiltCard>
        </div>
      </section>

      <section className="page-section">
        <SectionHeading
          description="Compact status, identity and completion components use the same semantic color tokens."
          eyebrow="06 / Status"
          title="Progress at a glance"
        />
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Goal progress" variant="elevated">
            <div className="space-y-5">
              <ProgressBar label="Build a portfolio" showValue value={38} />
              <ProgressBar label="Establish a reading routine" showValue value={72} variant="success" />
              <ProgressBar label="Practice a new skill" showValue size="lg" value={24} variant="warning" />
            </div>
          </Card>
          <Card title="Badges and identity" variant="elevated">
            <div className="flex flex-wrap gap-2">
              <Badge>Planned</Badge>
              <Badge icon={<Clock3 />} variant="primary">In progress</Badge>
              <Badge icon={<Check />} variant="success">Completed</Badge>
              <Badge variant="warning" withDot>Due soon</Badge>
              <Badge variant="error" withDot>Needs attention</Badge>
              <Badge variant="outline">Weekly goal</Badge>
            </div>
            <Divider className="my-5" />
            <div className="flex items-center gap-3">
              <Avatar name="Alex Morgan" size="sm" />
              <Avatar name="TaskPilot user" />
              <Avatar name="Project team" size="lg" />
              <span className="text-small text-text-secondary">Your planning space</span>
            </div>
          </Card>
        </div>
      </section>

      <section className="page-section">
        <SectionHeading
          description="Reusable feedback patterns make waiting, empty plans and recoverable errors feel intentional."
          eyebrow="07 / Feedback"
          title="Helpful states, not dead ends"
        />
        <div className="grid gap-4 lg:grid-cols-3">
          <Card title="Loading" variant="elevated">
            <div aria-label="Loading sample goal" className="space-y-3" role="status">
              <Skeleton height="1.1rem" width="62%" />
              <Skeleton height="0.85rem" width="92%" />
              <Skeleton height="0.85rem" width="78%" />
              <Skeleton height="0.45rem" shape="rect" width="100%" />
            </div>
          </Card>
          <EmptyState
            action={<Button icon={<Plus />} size="sm">Add a goal</Button>}
            description="Your first goal will become the starting point for a thoughtful plan."
            icon={<Target />}
            title="No goals yet"
          />
          <ErrorState
            action={<Button onClick={() => setNotice('Retry requested.')} size="sm" variant="secondary">Try again</Button>}
            description="Your plan is safe. Check your connection and try loading it again."
            title="Could not load this plan"
          />
        </div>
      </section>

      <section className="page-section">
        <SectionHeading
          description="Effects are opt-in and restrained. Motion presets, focusable overlays and small interactions form a reusable foundation."
          eyebrow="08 / Motion and overlays"
          title="Motion with a purpose"
        />
        <Card variant="elevated">
          <motion.div
            animate="visible"
            className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
            initial="hidden"
            variants={staggerChildren}
          >
            <MotionSample label="Fade in" variants={fadeIn} />
            <MotionSample label="Fade up" variants={fadeUp} />
            <MotionSample label="Fade down" variants={fadeDown} />
            <MotionSample label="Scale in" variants={scaleIn} />
          </motion.div>
          <Divider className="my-5" />
          <div className="flex flex-wrap items-center gap-3">
            <Tooltip content="Notifications are shown here when available.">
              <Button aria-label="Notification help" icon={<Bell />} size="icon" variant="outline" />
            </Tooltip>
            <Dropdown items={dropdownItems} label="Planning tools" />
            <Button onClick={() => setModalOpen(true)} variant="secondary">
              Open modal foundation
            </Button>
            {notice && (
              <span aria-live="polite" className="text-small text-success" role="status">
                {notice}
              </span>
            )}
          </div>
          <div className="mt-5 max-w-md">
            <DraggableCard>
              <Card
                description={
                  reduceMotion
                    ? 'This preview stays stationary when reduced motion is enabled.'
                    : 'Drag horizontally or use arrow keys. Vertical page scrolling stays available on touch screens.'
                }
                title="Swipe interaction foundation"
                variant="highlighted"
              />
            </DraggableCard>
          </div>
        </Card>
      </section>

      <footer className="border-t border-border py-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="mono text-label text-text-muted">FINIT · TASKPILOT · DESIGN FOUNDATION</p>
          <Link className="button button--ghost button--sm" to="/">
            Return to foundation
            <ArrowRight aria-hidden="true" className="size-4" />
          </Link>
        </div>
      </footer>

      <Modal
        description="A focused dialog foundation with keyboard dismissal and focus management."
        footer={
          <>
            <Button onClick={closeModal} variant="ghost">Cancel</Button>
            <Button icon={<WandSparkles />} onClick={closeModal}>Got it</Button>
          </>
        }
        onClose={closeModal}
        open={modalOpen}
        title="A thoughtful planning flow"
      >
        <div className="flex items-start gap-3">
          <span className="state__icon shrink-0"><Rocket aria-hidden="true" /></span>
          <p className="m-0 text-small leading-relaxed text-text-secondary">
            Dialogs keep a clear title, concise context and a deliberate next step.
            Press Escape to dismiss, or use Tab to move through the controls.
          </p>
        </div>
      </Modal>
    </PageContainer>
  )
}

export default DesignSystemPage
