<script lang="ts">
  import { countUp } from 'dusk-dawn';
  // Every trip, counted: the shelf added up. Only trips that have begun
  // count; the ones still to come are named beside them.
  import { distanceInPerspective } from '../../domain/analytics';
  import { formatDistance, grouped } from '../../domain/geo';
  import { distanceLine, lifetimeReport, type LifetimeReport } from '../../domain/lifetime';
  import { trips } from '../../state/app';
  import { plural } from '../../state/shelf';
  import BarSeries from '../charts/BarSeries.svelte';
  import ModalHead from '../ui/ModalHead.svelte';
  import SectionHeader from '../ui/SectionHeader.svelte';

  let report = $state.raw<LifetimeReport | null>(null);
  void trips.bundles().then((all) => {
    report = lifetimeReport(
      all.map((b) => ({
        trip: b.trip,
        party: { tripId: b.trip.id, travelers: b.travelers },
        segments: b.segments
      }))
    );
  });
</script>

<ModalHead eyebrow="Every trip" title="Counted" />
{#if report}
  {#if report.trips === 0}
    <p class="t-hint">
      Nothing to count yet: {report.upcoming > 0
        ? `${plural(report.upcoming, 'trip')} still to come.`
        : 'no trips on the shelf.'} The numbers start once a trip begins.
    </p>
  {:else}
    <div class="stats spread lifetime-stats">
      <div>
        <span class="t-stat accent" use:countUp={{ value: report.trips }}>{report.trips}</span><span
          class="t-field-label">{report.trips === 1 ? 'Trip' : 'Trips'}</span
        >
      </div>
      <div>
        <span class="t-stat" use:countUp={{ value: report.daysAway, format: (n) => grouped(Math.round(n)) }}
          >{grouped(report.daysAway)}</span
        ><span class="t-field-label">Days away</span>
      </div>
      <div>
        <span class="t-stat" use:countUp={{ value: report.countries.length }}>{report.countries.length}</span
        ><span class="t-field-label">{report.countries.length === 1 ? 'Country' : 'Countries'}</span>
      </div>
      <div>
        <span class="t-stat" use:countUp={{ value: report.flights }}>{report.flights}</span><span
          class="t-field-label">{report.flights === 1 ? 'Flight' : 'Flights'}</span
        >
      </div>
    </div>
    {@const far = distanceLine(report)}
    {@const round = distanceInPerspective(report.flownKm + report.groundKm)}
    {#if far}
      <p class="t-body-small">
        {far}
        {#if round}<em class="lifetime-em">{round}</em>{/if}
      </p>
    {/if}
    <p class="t-hint">
      {plural(report.nightsBooked, 'night')} booked, {plural(Math.round(report.hoursMoving), 'hour')} on the move{report.upcoming >
      0
        ? `, and ${plural(report.upcoming, 'trip')} still to come`
        : ''}.
    </p>
    {#if report.longestFlight}
      <div class="panel faint">
        <span class="t-field-label">Longest flight</span>
        <span class="t-body-small"
          >{report.longestFlight.label} · {formatDistance(report.longestFlight.km)}</span
        >
        <span class="t-hint">{report.longestFlight.tripName}</span>
      </div>
    {/if}
    {#if report.cities.length > 0}
      <SectionHeader label="Most nights" />
      <div class="panel"><BarSeries measures={report.cities} /></div>
    {/if}
    {#if report.airlines.length > 0}
      <SectionHeader label="Flown with" />
      <div class="panel"><BarSeries measures={report.airlines} /></div>
    {/if}
    {#if report.years.length > 1}
      <SectionHeader label="Year by year" />
      <div class="panel"><BarSeries measures={report.years} /></div>
    {/if}
    {#if report.countries.length > 0}
      <SectionHeader label="Countries" />
      <p class="t-body-small">{report.countries.join(' · ')}</p>
    {/if}
  {/if}
{/if}

<style>
  .lifetime-stats {
    justify-content: space-between;
  }
  .lifetime-em {
    color: var(--accent-amber);
  }
  .panel.faint {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
</style>
