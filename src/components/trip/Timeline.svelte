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
    shortLabel,
    terminalLabel,
    type Segment
  } from '../../domain/model';
  import type { EventRole, TimelineEvent, TimelineLink } from '../../domain/timeline';
  import { clock, duration, durationBetween } from '../../domain/time-text';
  import { transitSummary } from '../../domain/transit';
  import type { IconName } from '../../util/icons';
  import Icon from '../ui/Icon.svelte';
  import { useTrip } from './context';
  import TripOverview from './TripOverview.svelte';
  import { ui } from '../../state/ui.svelte';

  let { onopen }: { onopen: (segmentId: string) => void } = $props();
  const { model } = useTrip();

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
    if (role === 'CHECK_OUT' || (s.kind !== 'FLIGHT' && s.kind !== 'GROUND')) return null;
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
