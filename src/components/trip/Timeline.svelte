<script lang="ts">
  // The single column the whole app exists to produce: days in order, the
  // time in the left gutter in mono, and the awkward gaps between bookings
  // named rather than left blank.
  import { airlineName } from '../../catalog/airlines';
  import { RISK_LABEL } from '../../domain/connection-risk';
  import {
    designator,
    displayName,
    groundModeLabel,
    initials,
    nights,
    segmentEnd,
    segmentStart,
    shortLabel,
    terminalLabel,
    type Segment
  } from '../../domain/model';
  import type { EventRole, TimelineEvent, TimelineLink } from '../../domain/timeline';
  import { clock, dateRange, dayCompact, duration, durationBetween } from '../../domain/time-text';
  import { transitSummary } from '../../domain/transit';
  import type { IconName } from '../../util/icons';
  import Icon from '../ui/Icon.svelte';
  import { useTrip } from './context';
  import TripOverview from './TripOverview.svelte';
  import { ui } from '../../state/ui.svelte';

  let { onopen }: { onopen: (segmentId: string) => void } = $props();
  const { model, open } = useTrip();

  const party = $derived(model.party);
  const initialsById = $derived(new Map(party.map((t) => [t.id, initials(t)])));

  function iconFor(s: Segment): IconName {
    switch (s.kind) {
      case 'FLIGHT':
        return 'plane';
      case 'LODGING':
        return 'bed';
      case 'GROUND':
        return s.mode === 'TRAIN' || s.mode === 'TRANSIT' ? 'train' : 'car';
      case 'EXPERIENCE':
        return 'compass';
    }
  }

  function headline(s: Segment, role: EventRole): string {
    switch (s.kind) {
      case 'FLIGHT':
      case 'GROUND':
        return `${shortLabel(s.origin)} → ${shortLabel(s.destination)}`;
      case 'LODGING':
        return role === 'CHECK_OUT' ? `Check out · ${s.propertyName}` : s.propertyName;
      case 'EXPERIENCE':
        return s.name;
    }
  }

  function subtitle(s: Segment, role: EventRole): string {
    switch (s.kind) {
      case 'FLIGHT':
        return `${designator(s)} · ${s.operatedBy ?? airlineName(s.carrierCode)}`;
      case 'LODGING':
        return role === 'CHECK_OUT' ? s.origin.city || s.origin.name : (s.origin.address ?? s.origin.city);
      case 'GROUND':
        return groundModeLabel(s.mode);
      case 'EXPERIENCE':
        return s.origin.address ?? (s.origin.city || s.category);
    }
  }

  /**
   * A flight, or a train or coach between two short codes, is drawn as a
   * journey: the two ends large with the route between them, and what kind of
   * journey it is in a field label above. The shape marks it, not a colour
   * (amber and sage are too close to tell apart for some readers).
   */
  type Journey = { kind: string; from: string; fromPlace: string; to: string; toPlace: string };
  function journeyOf(s: Segment, role: EventRole): Journey | null {
    if (role === 'CHECK_OUT' || role === 'ARRIVE' || (s.kind !== 'FLIGHT' && s.kind !== 'GROUND'))
      return null;
    const [from, to] = [shortLabel(s.origin), shortLabel(s.destination)];
    if (s.kind === 'GROUND' && (from.length > 4 || to.length > 4)) return null;
    const kind =
      s.kind === 'FLIGHT'
        ? `${designator(s)} · ${s.operatedBy ?? airlineName(s.carrierCode)}`
        : [groundModeLabel(s.mode), s.provider].filter(Boolean).join(' · ');
    return {
      kind,
      from,
      fromPlace: s.origin.city || s.origin.name,
      to,
      toPlace: s.destination.city || s.destination.name
    };
  }

  function details(s: Segment, journey = false): string {
    const parts: (string | null)[] = [];
    switch (s.kind) {
      case 'FLIGHT':
        parts.push(
          // How long first, unless the route line already says it.
          journey ? null : durationBetween(s.startEpochMillis, s.endEpochMillis),
          s.departureTerminal && terminalLabel(s.departureTerminal),
          s.departureGate && `Gate ${s.departureGate}`,
          s.aircraft
        );
        break;
      case 'LODGING': {
        const n = nights(s);
        parts.push(`${n} night${n === 1 ? '' : 's'}`, s.roomDescription);
        break;
      }
      case 'GROUND':
        parts.push(
          journey ? null : durationBetween(s.startEpochMillis, s.endEpochMillis),
          journey ? null : s.provider
        );
        break;
      case 'EXPERIENCE':
        parts.push(s.category, durationBetween(s.startEpochMillis, s.endEpochMillis));
        break;
    }
    return parts.filter((p): p is string => !!p).join('  ·  ');
  }

  const LINK_ICON: Record<TimelineLink['nature'], IconName> = {
    CONNECTION: 'split',
    TRANSFER: 'car',
    FREE_TIME: 'coffee'
  };
  const LINK_LABEL: Record<TimelineLink['nature'], string> = {
    CONNECTION: 'Connection',
    TRANSFER: 'Transfer',
    FREE_TIME: 'Free'
  };
  function linkTone(link: TimelineLink): string {
    const level = link.verdict?.level;
    return level === 'BROKEN' || level === 'AT_RISK' ? 'danger' : level === 'TIGHT' ? 'tight' : '';
  }

  /** "Lands at NRT · Tokyo", "Arrives in Kyoto": a leg again on the day it ends. */
  function arrival(s: Segment): { title: string; detail: string } {
    if (s.kind !== 'FLIGHT' && s.kind !== 'GROUND') return { title: '', detail: '' };
    const to = s.destination;
    const where = to.code ? `${to.code} · ${to.city || to.name}` : to.city || to.name;
    const what =
      s.kind === 'FLIGHT' ? designator(s) : [groundModeLabel(s.mode), s.provider].filter(Boolean).join(' ');
    const left = `left ${s.origin.city || s.origin.name} ${dayCompact(segmentStart(s).toPlainDate())}, ${clock(segmentStart(s))}`;
    return {
      title: s.kind === 'FLIGHT' ? `Lands at ${where}` : `Arrives in ${where}`,
      detail: `${what} · ${left}`
    };
  }

  const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

  /** Marks only when the booking is for some of the party, not all of it. */
  function marks(entry: TimelineEvent): string[] {
    const ids = entry.segment.travelerIds;
    if (ids.length === 0 || ids.length >= initialsById.size) return [];
    return ids.map((id) => initialsById.get(id)).filter((m): m is string => m !== undefined);
  }

  // Worth a shortcut only once there is a past above the marker to scroll by.
  const nowIndex = $derived(model.timeline.findIndex((e) => e.type === 'now'));
  const showJump = $derived(nowIndex > 2 && nowIndex < model.timeline.length - 1);
  function jumpToNow() {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    document
      .getElementById('tl-now')
      ?.scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' });
  }

  // Whose trip the timeline shows: everyone, or one person's. Names while
  // they fit, initials past three or at large text (each still named for TalkBack).
  const filtered = $derived(party.find((t) => t.id === model.travelerFilter) ?? null);
  const whose = $derived([
    { id: null, short: 'Everyone', tiny: 'All', name: 'Everyone' },
    ...party.map((t) => ({
      id: t.id,
      short: party.length > 3 ? initials(t) : displayName(t),
      tiny: initials(t),
      name: displayName(t)
    }))
  ]);
</script>

<div class="timeline">
  <TripOverview />
  {#if party.length >= 2}
    <div class="segmented full whose" role="radiogroup" aria-label="Whose timeline">
      {#each whose as option (option.id ?? '')}
        <button
          type="button"
          role="radio"
          aria-checked={model.travelerFilter === option.id}
          aria-label={option.name}
          onclick={() => model.showOnly(option.id)}
          ><span class="name">{option.short}</span><span class="initials">{option.tiny}</span></button
        >
      {/each}
    </div>
  {/if}
  {#if showJump && !filtered}
    <div class="tl-tools">
      <button type="button" class="filter-hint t-hint" onclick={jumpToNow}>
        <Icon name="arrowDown" /> Jump to now
      </button>
    </div>
  {/if}

  {#if model.dossier && model.timeline.length === 0}
    <div class="empty-state">
      <Icon name="plane" />
      <p class="empty-title">Nothing booked yet</p>
      <p class="empty-text">Add a flight or a plan and it takes its place under its day.</p>
    </div>
  {/if}

  {#each model.timeline as entry, index (entry.key)}
    <div class="tl-entry" style:--order={Math.min(index, 12)}>
      {#if entry.type === 'day'}
        <div class="tl-day">
          <h2 class="t-section-heading">{entry.headline}</h2>
          <span class="tl-rule"></span>
          <span class="tl-day-meta">
            {#if entry.dayNumber !== null}<span class="t-field-label tl-day-number"
                >Day {entry.dayNumber}</span
              >{/if}
            <span class="t-field-label">{entry.zoneLabel}</span>
          </span>
        </div>
        {#if entry.clockChange}
          <p class="tl-clock t-hint"><Icon name="clock" /> {entry.clockChange} · {entry.zoneLabel}</p>
        {/if}
      {:else if entry.type === 'now'}
        <div class="tl-now" id="tl-now">
          <span class="t-field-label tl-gutter">Now</span>
          <span class="tl-rule"></span>
          <span class="t-data-small">{entry.label}</span>
        </div>
      {:else if entry.type === 'link'}
        {@const fits = model.freeTime.get(entry.key) ?? []}
        {@const detail = entry.verdict?.reason ?? (entry.estimate ? transitSummary(entry.estimate) : null)}
        <div class="tl-link {linkTone(entry)}">
          <span class="tl-gutter"><span class="tl-thread"></span></span>
          <div class="tl-link-body">
            <div class="tl-link-head">
              <Icon name={LINK_ICON[entry.nature]} />
              <span class="t-data-small">{LINK_LABEL[entry.nature]} · {duration(entry.gapMinutes)}</span>
              {#if entry.verdict}
                <span class="t-field-label">{RISK_LABEL[entry.verdict.level].toLowerCase()}</span>
              {/if}
            </div>
            {#if detail}<span class="t-hint">{detail}</span>{/if}
            {#if fits.length > 0}
              <span class="t-hint tl-fits">Would fit: {fits.map((i) => i.title).join(' · ')}</span>
            {/if}
          </div>
        </div>
      {:else if entry.type === 'nights'}
        {@const run = entry.run}
        {@const until = run.firstNight.add({ days: run.nights })}
        <div class="tl-link tight tl-aside">
          <span class="tl-gutter"><span class="tl-thread"></span></span>
          <div class="tl-link-body">
            <div class="tl-link-head">
              <Icon name="bed" />
              <span class="t-data-small">Nowhere to stay · {plural(run.nights, 'night')}</span>
            </div>
            <span class="t-hint"
              >{run.place.city || run.place.name}, {dateRange(run.firstNight, until)}: no stay is booked for {run.nights ===
              1
                ? 'this night'
                : 'these nights'}.</span
            >
            <button
              type="button"
              class="link-button accent tl-aside-action"
              onclick={() =>
                open({
                  name: 'addPlan',
                  stay: { where: run.place.city || run.place.name, from: run.firstNight, to: until }
                })}><Icon name="plus" /> Add a stay</button
            >
          </div>
        </div>
      {:else if entry.type === 'clash'}
        {@const clash = entry.clash}
        <div class="tl-link danger tl-aside">
          <span class="tl-gutter"><span class="tl-thread"></span></span>
          <div class="tl-link-body">
            <div class="tl-link-head">
              <Icon name="alert" />
              <span class="t-data-small"
                >Two stays · {clash.nights === 1
                  ? `the night of ${dayCompact(clash.firstNight)}`
                  : `${clash.nights} nights from ${dayCompact(clash.firstNight)}`}</span
              >
            </div>
            <span class="t-hint"
              >{clash.first.propertyName} and {clash.second.propertyName} are both booked for {clash.nights ===
              1
                ? 'it'
                : 'them'}. Check one is not left over from a change of plan.</span
            >
          </div>
        </div>
      {:else if entry.role === 'ARRIVE'}
        {@const segment = entry.segment}
        {@const landing = arrival(segment)}
        <div class="tl-event" class:past={entry.state === 'PAST'} class:active={entry.state === 'ACTIVE'}>
          <div class="tl-gutter">
            <span class="t-data">{clock(entry.localTime)}</span>
          </div>
          <span class="tl-mark"><Icon name={iconFor(segment)} /></span>
          <button
            type="button"
            class="panel tl-card tl-arrival"
            aria-current={ui.screen.name === 'trip' && ui.screen.segmentId === segment.id
              ? 'true'
              : undefined}
            onclick={() => onopen(segment.id)}
          >
            <span class="t-card-title">{landing.title}</span>
            <span class="t-hint">{landing.detail}</span>
          </button>
        </div>
      {:else}
        {@const segment = entry.segment}
        {@const journey = journeyOf(segment, entry.role)}
        <div class="tl-event" class:past={entry.state === 'PAST'} class:active={entry.state === 'ACTIVE'}>
          <div class="tl-gutter">
            <span class="t-data">{clock(entry.localTime)}</span>
            {#if entry.arrivalDayOffset && !journey}<span class="t-field-label">{entry.arrivalDayOffset}</span
              >{/if}
          </div>
          <span class="tl-mark"><Icon name={iconFor(segment)} /></span>
          <button
            type="button"
            class="panel tl-card"
            style:view-transition-name={ui.opening === segment.id ? 'booking' : null}
            aria-current={ui.screen.name === 'trip' && ui.screen.segmentId === segment.id
              ? 'true'
              : undefined}
            onclick={() => onopen(segment.id)}
          >
            {#if journey}
              <span class="tl-card-top">
                <span class="t-field-label journey-kind">{journey.kind}</span>
                {#if marks(entry).length > 0}
                  <span class="tl-marks">
                    {#each marks(entry) as mark, i (i)}<span class="party-mark small">{mark}</span>{/each}
                  </span>
                {/if}
              </span>
              <span class="journey">
                <span class="journey-end">
                  <span class="journey-code">{journey.from}</span>
                  <span class="t-hint ellipsis">{journey.fromPlace}</span>
                </span>
                <span class="journey-route" aria-hidden="true">
                  <span class="t-data-small"
                    >{durationBetween(segment.startEpochMillis, segment.endEpochMillis)}</span
                  >
                  <span class="journey-line"><Icon name={iconFor(segment)} /></span>
                </span>
                <span class="journey-end to">
                  <span class="journey-code">{journey.to}</span>
                  <span class="t-data-small"
                    >{clock(segmentEnd(segment))}{entry.arrivalDayOffset
                      ? ` ${entry.arrivalDayOffset}`
                      : ''}</span
                  >
                </span>
              </span>
            {:else}
              <span class="tl-card-top">
                <span class="tl-card-text">
                  <span class="t-card-title">{headline(segment, entry.role)}</span>
                  <span class="t-hint">{subtitle(segment, entry.role)}</span>
                </span>
                {#if marks(entry).length > 0}
                  <span class="tl-marks">
                    {#each marks(entry) as mark, i (i)}<span class="party-mark small">{mark}</span>{/each}
                  </span>
                {/if}
              </span>
            {/if}
            {#if details(segment, journey !== null)}
              <span class="t-data-small tl-details">{details(segment, journey !== null)}</span>
            {/if}
          </button>
        </div>
      {/if}
    </div>
  {/each}
</div>

<style>
  /* Whose timeline: names while they fit, initials once the text is large. */
  .whose .initials {
    display: none;
  }
  @container timeline (max-width: 20em) {
    .whose .name {
      display: none;
    }
    .whose .initials {
      display: inline;
    }
  }
  .timeline {
    /* In rem, so the time column grows with the phone's text size: at 200% a
     56px column held "16:2" and the plane icon sat on the 0. */
    --gutter: 3.5rem;
    --mark: 2.125rem;
    container: timeline / inline-size;
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }
  .tl-entry {
    animation: settle-in var(--dur-settle) var(--ease-settle) both;
    animation-delay: calc(var(--order) * 30ms);
  }
  .filter-hint {
    align-self: flex-end;
    padding: 2px var(--space-2);
    border-radius: var(--radius);
  }
  .filter-hint:hover {
    background: var(--hover-bg);
  }
  .tl-rule {
    flex: 1;
    height: 1px;
    background: var(--border-faint);
  }
  .tl-day {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-4) 0 var(--space-1);
  }
  .tl-day .t-section-heading {
    /* "Wednesday 18 November" on one line at phone width. */
    font-size: clamp(1.5rem, 6.4vw, 1.875rem);
  }
  .tl-day .t-field-label {
    margin: 0;
    color: var(--text-dim);
  }
  .tl-day-meta {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 2px;
  }
  .tl-day-meta .t-field-label {
    white-space: nowrap;
  }
  .tl-day .tl-day-number {
    color: var(--text-dim);
  }
  .tl-clock {
    display: flex;
    align-items: center;
    gap: var(--space-1);
    margin: 0 0 var(--space-1);
  }
  .tl-clock :global(svg) {
    color: var(--accent-amber);
    width: 14px;
    height: 14px;
  }
  .tl-tools {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .tl-tools .filter-hint {
    align-self: auto;
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
  }
  .tl-tools .filter-hint:only-child {
    margin-right: auto;
  }
  .tl-now {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    /* Bright amber is a fill: as text it fails on Dawn's paper (1.8:1). */
    color: var(--accent-amber);
  }
  .tl-now .tl-gutter {
    margin: 0;
    color: var(--accent-amber);
  }
  .tl-now .tl-rule {
    background: rgba(var(--accent-amber-rgb), 0.55);
  }
  .tl-now .t-data-small {
    color: var(--accent-amber);
  }
  .tl-gutter {
    width: var(--gutter);
    flex-shrink: 0;
    display: flex;
    flex-direction: column;
  }
  .tl-gutter .t-data {
    color: var(--text-muted);
  }
  .tl-gutter .t-field-label {
    margin: 0;
    color: var(--text-dim);
  }
  .tl-link {
    display: flex;
    color: var(--text-dim);
  }
  .tl-thread {
    margin-left: 6px;
    width: 1px;
    min-height: 44px;
    height: 100%;
    background: var(--border-faint);
  }
  .tl-link-body {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: var(--space-1) 0;
  }
  .tl-link-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 var(--space-2);
  }
  .tl-link-head :global(svg) {
    width: 14px;
    height: 14px;
  }
  .tl-link-head .t-data-small,
  .tl-link-head .t-field-label {
    margin: 0;
    color: inherit;
  }
  .tl-link.tight {
    color: var(--accent-amber);
  }
  /* What the bookings leave unsaid reads in the dim body colour; the head
     carries the tone. */
  .tl-aside .t-hint {
    color: var(--text-dim);
  }
  .tl-aside-action {
    align-self: flex-start;
    margin-left: calc(-1 * var(--space-3));
  }
  /* A leg seen again on the day it ends: quieter than the booking itself. */
  .tl-arrival {
    gap: 2px;
    padding-top: var(--space-2);
    padding-bottom: var(--space-2);
  }
  .tl-link.danger {
    color: var(--danger);
  }
  .tl-fits {
    color: var(--accent-sage);
  }
  .tl-event {
    display: flex;
    align-items: flex-start;
  }
  .tl-event .tl-gutter {
    padding-top: 2px;
  }
  .tl-mark {
    width: var(--mark);
    flex-shrink: 0;
    display: flex;
    justify-content: center;
    padding-top: 2px;
  }
  .tl-mark :global(svg) {
    box-sizing: content-box;
    width: 14px;
    height: 14px;
    padding: 6px;
    border-radius: var(--radius);
    background: var(--chip-bg);
    color: var(--text-muted);
  }
  .tl-event.active .tl-mark :global(svg) {
    background: rgba(var(--accent-amber-rgb), 0.22);
    color: var(--accent-amber);
  }
  /* The booking under way: its card carries the amber the marker already wears. */
  .tl-event.active .tl-card {
    border-color: rgba(var(--accent-amber-rgb), 0.45);
    box-shadow: inset 2px 0 0 var(--accent-amber);
  }
  .tl-event.past .tl-mark :global(svg) {
    background: var(--panel-bg-faint);
    color: var(--text-faint);
  }
  .tl-event.past .tl-gutter .t-data,
  .tl-event.past .t-card-title {
    color: var(--text-dim);
  }
  .tl-event.past .t-card-title {
    color: var(--text-muted);
  }
  .tl-card {
    flex: 1;
    min-width: 0;
    padding: var(--space-3);
    display: flex;
    flex-direction: column;
    /* Whatever the layout, a card never pushes the page sideways: Chromium can
       keep the wide-text container query stale for a moment after the text
       size changes, and the card is then narrower than its contents. */
    overflow: clip;
  }
  .tl-card .t-card-title {
    overflow-wrap: anywhere;
  }
  .tl-card-top {
    display: flex;
    justify-content: space-between;
    gap: var(--space-2);
  }
  .tl-card-text {
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  /* A flight or a train: the two ends large, the route between them. */
  .journey-kind {
    margin: 0;
    color: var(--text-dim);
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .tl-card {
    container: card / inline-size;
  }
  .journey {
    display: grid;
    grid-template-columns: minmax(0, auto) minmax(2.5rem, 1fr) minmax(0, auto);
    grid-template-areas: 'from route to';
    align-items: center;
    gap: var(--space-2);
    margin-top: var(--space-2);
  }
  .journey > .journey-end {
    grid-area: from;
  }
  .journey > .journey-end.to {
    grid-area: to;
  }
  .journey > .journey-route {
    grid-area: route;
  }
  /* A narrow card (large text): the two ends side by side, the route under them. */
  @container card (max-width: 15em) {
    .journey {
      grid-template-columns: minmax(0, 1fr) minmax(0, auto);
      grid-template-areas:
        'from to'
        'route route';
    }
  }
  .journey-end {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .journey-end.to {
    align-items: flex-end;
    text-align: right;
  }
  .journey-code {
    font-family: var(--font-serif);
    font-size: 1.75rem;
    line-height: 1.05;
    color: var(--text-heading);
    font-variation-settings: 'opsz' 72;
  }
  .journey-route {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    min-width: 0;
    color: var(--text-dim);
  }
  .journey-line {
    display: flex;
    align-items: center;
    gap: var(--space-1);
    width: 100%;
    color: var(--accent-amber);
  }
  .journey-line::before,
  .journey-line::after {
    content: '';
    flex: 1;
    border-top: 1px dashed var(--border-soft);
  }
  .journey-line :global(svg) {
    flex-shrink: 0;
    width: 16px;
    height: 16px;
  }
  .tl-details {
    margin-top: var(--space-2);
    color: var(--text-dim);
    /* Two lines before anything is cut: the gate and the room are why the card is opened. */
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
    overflow-wrap: anywhere;
  }
  /* Large text (the column is under 20em of its own type, about 115% text on a
   phone): the booking's icon goes under its time, and the card keeps the
   width the icon took. */
  @container timeline (max-width: 20em) {
    .tl-event {
      display: grid;
      grid-template-columns: var(--gutter) minmax(0, 1fr);
      grid-template-rows: auto 1fr;
    }
    .tl-event .tl-gutter {
      grid-column: 1;
      grid-row: 1;
    }
    .tl-event .tl-mark {
      grid-column: 1;
      grid-row: 2;
      width: auto;
      justify-content: flex-start;
      padding-top: var(--space-2);
    }
    .tl-event .tl-card {
      grid-column: 2;
      grid-row: 1 / span 2;
    }
  }
  /* The open booking: an amber rule and a ring, no tint (amber under dim text
   costs Dawn its 4.5:1). */
  .tl-card[aria-current='true'] {
    border-color: var(--accent-amber);
    box-shadow: 0 0 0 1px var(--accent-amber);
  }
</style>
