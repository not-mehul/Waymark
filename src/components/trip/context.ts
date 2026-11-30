// What every screen and dialog inside an open trip shares: the trip itself,
// and the one dialog slot over it.

import { getContext, setContext } from 'svelte';
import type { Expense, Idea, Segment, Traveler } from '../../domain/model';
import type { StayNights } from '../../state/plan';
import type { TripModel } from '../../state/trip.svelte';

export type TripSheet =
  | { name: 'menu' }
  | { name: 'edit' }
  | { name: 'reminders' }
  | { name: 'online' }
  | { name: 'delete' }
  | { name: 'addPlan'; stay?: StayNights }
  | { name: 'addTraveler' }
  | { name: 'addIdea' }
  | { name: 'tripCode' }
  | { name: 'expense'; expense: Expense | null; fromBooking?: Segment }
  | { name: 'rate'; currency: string }
  | { name: 'settleCurrency' }
  | { name: 'budget' }
  | { name: 'scheduleIdea'; idea: Idea }
  | { name: 'editTraveler'; traveler: Traveler }
  | { name: 'person'; traveler: Traveler }
  | { name: 'removeTraveler'; traveler: Traveler }
  | { name: 'reference'; label: string; code: string }
  | { name: 'document'; documentId: string }
  | { name: 'afterTrip' };

export interface TripContext {
  model: TripModel;
  open(sheet: TripSheet): void;
  close(): void;
}

const KEY = Symbol('trip');

export const provideTrip = (context: TripContext) => setContext(KEY, context);
export const useTrip = () => getContext<TripContext>(KEY);
