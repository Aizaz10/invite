import { useEffect, useLayoutEffect, useRef, useState } from 'react'

const HONOREE = ['Muhammad', 'Arham Rehan']
const EVENT_DATE = '2026-12-19'
const COUNTDOWN_TARGET = Date.parse(`${EVENT_DATE}T22:00:00+05:00`)
const DOOR_TRANSITION_MS = 1500
const IDLE_DELAY_MS = 4000
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'
const SCROLL_INPUTS = ['touchstart', 'touchmove', 'wheel', 'mousedown', 'keydown']

function useViewportReveals(contentRef, started) {
  useLayoutEffect(() => {
    if (!started || !window.IntersectionObserver) return

    const motion = window.matchMedia(REDUCED_MOTION)
    if (motion.matches) return

    const content = contentRef.current
    // Observe each item so slow scrolling reveals it while it is on screen.
    const selector = '[data-reveal], [data-reveal-item]'
    const items = content.querySelectorAll(selector)

    let observer
    try {
      observer = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue

          const item = entry.target
          if (item.dataset.revealState === 'waiting') {
            item.dataset.revealState = 'entered'
          }
          observer.unobserve(item)
        }
      }, { rootMargin: '0px 0px -16px 0px' })

      for (const item of items) observer.observe(item)
    } catch {
      observer?.disconnect()
      return
    }

    for (const item of items) item.dataset.revealState = 'waiting'

    function revealOnFocus(event) {
      const item = event.target.closest(selector)
      if (!item) return

      item.removeAttribute('data-reveal-state')
      observer.unobserve(item)
    }

    function clearReveals() {
      observer.disconnect()
      for (const item of items) item.removeAttribute('data-reveal-state')
    }

    function onMotionChange() {
      if (motion.matches) clearReveals()
    }

    content.addEventListener('focusin', revealOnFocus)
    motion.addEventListener('change', onMotionChange)

    return () => {
      clearReveals()
      content.removeEventListener('focusin', revealOnFocus)
      motion.removeEventListener('change', onMotionChange)
    }
  }, [contentRef, started])
}

function useAutoScroll(enabled) {
  const idleTimer = useRef(null)

  useEffect(() => {
    if (!enabled) return

    const motion = window.matchMedia(REDUCED_MOTION)
    let scrollInterval

    function stop() {
      window.clearTimeout(idleTimer.current)
      window.clearInterval(scrollInterval)
    }

    function atBottom() {
      return (
        Math.ceil(window.scrollY + window.innerHeight) >=
        document.documentElement.scrollHeight
      )
    }

    function schedule(delay) {
      stop()

      if (motion.matches || document.hidden) return

      idleTimer.current = window.setTimeout(() => {
        if (atBottom()) return

        scrollInterval = window.setInterval(() => {
          if (atBottom()) {
            stop()
            return
          }

          window.scrollBy(0, 1)
        }, 25)
      }, delay)
    }

    function onInteraction() {
      schedule(IDLE_DELAY_MS)
    }

    const listenerOptions = { passive: true, capture: true }
    for (const event of SCROLL_INPUTS) {
      window.addEventListener(event, onInteraction, listenerOptions)
    }
    document.addEventListener('visibilitychange', onInteraction)
    motion.addEventListener('change', onInteraction)
    schedule(850)

    return () => {
      stop()
      for (const event of SCROLL_INPUTS) {
        window.removeEventListener(event, onInteraction, listenerOptions)
      }
      document.removeEventListener('visibilitychange', onInteraction)
      motion.removeEventListener('change', onInteraction)
    }
  }, [enabled])
}

function useScrollControlPosition(open, controlRef) {
  useEffect(() => {
    if (!open) return

    const control = controlRef.current
    const walker = document.createTreeWalker(control.parentElement, NodeFilter.SHOW_TEXT)
    const textNodes = []
    while (walker.nextNode()) {
      if (walker.currentNode.textContent.trim()) textNodes.push(walker.currentNode)
    }

    const protectedAreas = control.parentElement.querySelectorAll('main a, footer')
    const preferredAreas = control.parentElement.querySelectorAll(
      '.countdown, .detail-card:has(.event-schedule), .dua__urdu',
    )
    const range = document.createRange()
    const viewport = window.visualViewport
    const clearance = 8
    let lift = 0
    let frame = 0

    function positionControl() {
      frame = 0
      const { left, right, bottom, height } = control.getBoundingClientRect()
      if (!height) return

      const style = getComputedStyle(control)
      const viewportTop = viewport?.offsetTop ?? 0
      const viewportBottom = viewportTop + (viewport?.height ?? window.innerHeight)
      const safeTop = parseFloat(style.getPropertyValue('--safe-top')) || 0
      const restingBottom = bottom + lift
      const availableBottom = Math.min(restingBottom, viewportBottom - parseFloat(style.bottom))
      const minimumBottom = viewportTop + safeTop + clearance + height
      const bounds = Array.from(protectedAreas, (area) => area.getBoundingClientRect())
      for (const node of textNodes) {
        range.selectNodeContents(node)
        bounds.push(...range.getClientRects())
      }

      function findClearBottom(areas) {
        const obstacles = areas
          .filter((rect) => (
            rect.right > left - clearance && rect.left < right + clearance &&
            rect.bottom > viewportTop && rect.top < availableBottom + clearance
          ))
          .sort((first, second) => second.bottom - first.bottom)
        let clearBottom = availableBottom
        for (const rect of obstacles) {
          if (rect.bottom + clearance <= clearBottom - height) break
          clearBottom = Math.min(clearBottom, rect.top - clearance)
        }
        return clearBottom
      }

      // Prefer a gap outside the full text and card blocks.
      const blockBounds = Array.from(preferredAreas, (area) => area.getBoundingClientRect())
      let clearBottom = findClearBottom([...bounds, ...blockBounds])
      if (clearBottom < minimumBottom) {
        clearBottom = findClearBottom(bounds)
      }

      // A short visual viewport may have no room for a floating control.
      control.style.visibility = clearBottom < minimumBottom ? 'hidden' : ''
      const nextLift = restingBottom - Math.max(clearBottom, minimumBottom)
      if (nextLift !== lift) {
        lift = nextLift
        control.style.translate = `0 ${-lift}px`
      }
    }

    function schedulePosition() {
      if (!frame) frame = window.requestAnimationFrame(positionControl)
    }

    positionControl()
    window.addEventListener('scroll', schedulePosition, { passive: true })
    window.addEventListener('resize', schedulePosition)
    viewport?.addEventListener('resize', schedulePosition)
    viewport?.addEventListener('scroll', schedulePosition)
    document.fonts.addEventListener('loadingdone', schedulePosition)

    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedulePosition)
      window.removeEventListener('resize', schedulePosition)
      viewport?.removeEventListener('resize', schedulePosition)
      viewport?.removeEventListener('scroll', schedulePosition)
      document.fonts.removeEventListener('loadingdone', schedulePosition)
      control.style.removeProperty('translate')
      control.style.removeProperty('visibility')
    }
  }, [open, controlRef])
}

function Rosette({ className = '' }) {
  return <span aria-hidden="true" className={`rosette ${className}`} />
}

function Ornament({ className = '', reveal = false }) {
  return (
    <div className={`ornament ${className}`} data-reveal={reveal ? 'divider' : undefined} aria-hidden="true">
      <Rosette />
    </div>
  )
}

function Door({ side, onTransitionEnd }) {
  return (
    <div className={`door door--${side}`} aria-hidden="true" onTransitionEnd={onTransitionEnd}>
      <div className="door__inlay">
        <Rosette className="door__rosette door__rosette--upper" />
        <Rosette className="door__rosette door__rosette--lower" />
      </div>
    </div>
  )
}

function OpeningDoors({ opening, onOpen, onOpened }) {
  function onDoorTransitionEnd(event) {
    if (opening && event.target === event.currentTarget && event.propertyName === 'transform') {
      onOpened()
    }
  }

  return (
    <div
      className={`doorway ${opening ? 'doorway--opening' : ''}`}
      style={{ '--door-duration': DOOR_TRANSITION_MS + 'ms' }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="doorway-title"
    >
      <Door side="left" />
      <Door side="right" onTransitionEnd={onDoorTransitionEnd} />
      <div className="doorway__card">
        <Ornament />
        <h2 id="doorway-title" className="doorway__title">
          <span>Takmeel-</span><span>ul-Quran</span>
        </h2>
        <p className="doorway__name">
          {HONOREE[0]}<br />{' '}{HONOREE[1]}
        </p>
        <button
          type="button"
          className="doorway__button"
          onClick={onOpen}
          disabled={opening}
          autoFocus
        >
          Open invitation
        </button>
      </div>
    </div>
  )
}

function OpeningVerse({ verseRef }) {
  return (
    <section
      ref={verseRef}
      tabIndex={-1}
      className="hero section-ivory px-4 pb-6 pt-6 text-center sm:px-8 sm:pb-8 sm:pt-8"
      aria-label="Opening Quranic verse"
    >
      <div className="hero__frame mx-auto max-w-6xl px-4 pt-10 sm:px-10 sm:pt-14" data-reveal="verse">
        <Rosette className="hero__rosette" />
        <figure className="mt-5 sm:mt-6">
          <blockquote>
            <p className="hero__arabic" lang="ar" dir="rtl">
              وَرَتِّلِ الْقُرْآنَ تَرْتِيلًا
            </p>
            <p className="hero__translation mt-2">
              “And recite the Quran with measured recitation.”
            </p>
          </blockquote>
          <figcaption className="label mt-3">Surah Al-Muzzammil 73:4</figcaption>
        </figure>
        <span className="hero__scroll-line" aria-hidden="true" />
      </div>
    </section>
  )
}

function Invitation({ guest }) {
  return (
    <section
      className="px-5 py-12 text-center sm:py-14"
      aria-labelledby="honoree"
    >
      <div className="mx-auto max-w-5xl">
        {guest && (
          <p className="greeting mb-4" data-reveal-item="">
            Respected <bdi>{guest}</bdi>,
          </p>
        )}
        <p className="label invitation-host" data-reveal-item="">Mr. &amp; Mrs. Shahzada Alam</p>
        <p className="label invitation-copy mx-auto mt-4 max-w-xl" data-reveal-item="">
          Cordially invite you to the Takmeel-ul-Quran of their beloved grandson
        </p>
        <h1 id="honoree" className="honoree mt-7" data-reveal-item="">
          {HONOREE[0]}<br />{' '}{HONOREE[1]}
        </h1>
      </div>
    </section>
  )
}

function secondsUntilCelebration() {
  return Math.max(0, Math.ceil((COUNTDOWN_TARGET - Date.now()) / 1000))
}

function Countdown() {
  const [remaining, setRemaining] = useState(secondsUntilCelebration)

  useEffect(() => {
    const interval = window.setInterval(() => {
      const seconds = secondsUntilCelebration()
      setRemaining(seconds)
      if (seconds === 0) window.clearInterval(interval)
    }, 1000)

    return () => window.clearInterval(interval)
  }, [])

  const parts = [
    ['Days', Math.floor(remaining / 86400)],
    ['Hours', Math.floor(remaining / 3600) % 24],
    ['Minutes', Math.floor(remaining / 60) % 60],
    ['Seconds', remaining % 60],
  ]

  return (
    <section className="section-ivory px-4 py-12 text-center sm:px-8 sm:py-14" aria-labelledby="event-date">
      <Ornament className="mb-3" reveal />
      <h2 id="event-date" className="section-title" data-reveal="up">
        <time dateTime={EVENT_DATE}>Saturday, 19th December 2026</time>
      </h2>
      <dl className="countdown mx-auto mt-6 grid max-w-lg grid-cols-4" aria-label="Countdown to the celebration">
        {parts.map(([unit, value]) => (
          <div className="countdown__arch" key={unit} data-reveal-item="">
            <dt className="label countdown__label">{unit}</dt>
            <dd>{String(value).padStart(2, '0')}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

function DetailCard({ label, children, symbol, arched = false, stagger = false }) {
  return (
    <div className={`detail-card ${arched ? 'detail-card--arched' : ''}`} data-reveal={stagger ? undefined : 'up'}>
      <span className={`detail-icon detail-icon--${symbol}`} aria-hidden="true" data-reveal-item={stagger ? '' : undefined} />
      <dt className="label" data-reveal-item={stagger ? '' : undefined}>{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

function EventDetails() {
  return (
    <>
      <section className="section-ivory px-5 py-12 text-center sm:py-14" aria-label="Schedule and venue">
        <dl className="mx-auto grid max-w-3xl gap-4 sm:grid-cols-2 sm:gap-5">
          <DetailCard label="Schedule" symbol="clock" stagger>
            <ul className="event-schedule" role="list">
              <li data-reveal-item=""><time dateTime="22:00">10:00 PM</time><span aria-hidden="true">—</span>Gathering</li>
              <li data-reveal-item=""><time dateTime="22:30">10:30 PM</time><span aria-hidden="true">—</span>Bayan</li>
              <li data-reveal-item=""><time dateTime="23:00">11:00 PM</time><span aria-hidden="true">—</span>Dinner</li>
            </ul>
          </DetailCard>
          <DetailCard label="Venue" symbol="pin">
            <p className="event-venue">Ibne Insha Park</p>
            <p className="event-address">Allama Iqbal Town, North Nazimabad, Karachi</p>
            <a
              className="mt-3 inline-flex min-h-12 items-center justify-center gap-2 rounded-sm border border-gold bg-navy px-4 py-2 font-sans text-base font-semibold text-gold underline-offset-4 hover:border-antique-gold hover:bg-ivory hover:text-ink hover:underline"
              href="https://www.google.com/maps/search/?api=1&query=Ibne+Insha+Park+Allama+Iqbal+Town+North+Nazimabad+Karachi"
              target="_blank"
              rel="noopener noreferrer"
            >
              <span className="detail-icon detail-icon--pin m-0! shrink-0 text-inherit!" aria-hidden="true" />
              Open in Google Maps
            </a>
          </DetailCard>
        </dl>
      </section>

      <section className="px-5 py-12 text-center sm:py-14" aria-label="Dress code">
        <dl className="mx-auto grid max-w-sm">
          <DetailCard label="Dress code" symbol="dress" stagger arched>
            <ul className="space-y-2 text-left font-sans text-lg leading-relaxed" role="list">
              <li data-reveal-item=""><strong className="font-semibold">Men:</strong> Off-white</li>
              <li data-reveal-item=""><strong className="font-semibold">Women:</strong> Dark</li>
            </ul>
          </DetailCard>
        </dl>
      </section>
    </>
  )
}

function ClosingDua() {
  return (
    <section className="section-ivory px-5 py-12 text-center sm:py-14" aria-label="Closing dua">
      <div className="mx-auto max-w-3xl">
        <Ornament className="mb-6" reveal />
        <p className="dua__english mx-auto max-w-2xl" data-reveal="fade">
          O Allah, make the Holy Quran the spring of his heart, the light of his chest,
          and grant Muhammad Arham steadfastness and barakah in preserving and practicing Your Word.
        </p>
        <p className="dua__urdu mx-auto mt-5 max-w-xl" lang="ur" dir="rtl" data-reveal="fade">
          اے اللہ! قرآنِ پاک کو اس کے دل کی بہار بنا دے اور اسے اس پر عمل کرنے اور یاد رکھنے کی توفیق عطا فرما۔
        </p>
        <Ornament className="mt-7" reveal />
      </div>
    </section>
  )
}

function Contact() {
  return (
    <footer className="contact px-5 py-3 text-center" data-reveal="fade">
      <a
        href="https://wa.me/923702542641"
        target="_blank"
        rel="noopener noreferrer"
        className="underline underline-offset-4"
      >
        Click here
      </a>{' '}
      to make yours
    </footer>
  )
}

export default function App() {
  const [doorState, setDoorState] = useState('closed')
  const [autoScroll, setAutoScroll] = useState(true)
  const contentRef = useRef(null)
  const verseRef = useRef(null)
  const scrollControlRef = useRef(null)
  const open = doorState === 'open'
  const guest = new URLSearchParams(window.location.search).get('to')?.trim()

  useViewportReveals(contentRef, doorState !== 'closed')
  useAutoScroll(open && autoScroll)
  useScrollControlPosition(open, scrollControlRef)

  useEffect(() => {
    if (open) {
      verseRef.current?.focus({ preventScroll: true })
      return
    }

    document.body.classList.add('doors-closed')
    return () => document.body.classList.remove('doors-closed')
  }, [open])

  useEffect(() => {
    if (doorState !== 'opening') return

    const motion = window.matchMedia(REDUCED_MOTION)
    function finishIfReduced() {
      if (motion.matches) setDoorState('open')
    }

    const fallback = window.setTimeout(() => setDoorState('open'), DOOR_TRANSITION_MS + 100)
    motion.addEventListener('change', finishIfReduced)
    finishIfReduced()
    return () => {
      window.clearTimeout(fallback)
      motion.removeEventListener('change', finishIfReduced)
    }
  }, [doorState])

  function openInvitation() {
    window.scrollTo(0, 0)
    const reduceMotion = window.matchMedia(REDUCED_MOTION).matches
    setDoorState(reduceMotion ? 'open' : 'opening')
  }

  const scrollAction = autoScroll ? 'Pause auto-scroll' : 'Resume auto-scroll'

  return (
    <>
      <div ref={contentRef} inert={!open}>
        <main>
          <OpeningVerse verseRef={verseRef} />
          <Invitation guest={guest} />
          <Countdown />
          <EventDetails />
          <ClosingDua />
        </main>
        <Contact />
        <button
          ref={scrollControlRef}
          className="scroll-control"
          type="button"
          aria-label={scrollAction}
          title={scrollAction}
          onClick={() => setAutoScroll((enabled) => !enabled)}
        >
          <span className={autoScroll ? 'scroll-icon--pause' : 'scroll-icon--play'} aria-hidden="true" />
        </button>
      </div>

      {!open && (
        <OpeningDoors
          opening={doorState === 'opening'}
          onOpen={openInvitation}
          onOpened={() => setDoorState('open')}
        />
      )}
    </>
  )
}
