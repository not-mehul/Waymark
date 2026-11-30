import { describe, expect, it } from 'vitest';
import { place } from '../../src/domain/model';
import {
  flightStatusUrl,
  mapsUrl,
  phoneUrl,
  placeWords,
  websiteLabel,
  websiteUrl
} from '../../src/domain/contact';

const hotel = place({
  name: 'The Bloomsbury Rooms',
  city: 'London',
  country: 'GB',
  latitude: 51.5207,
  longitude: -0.1262,
  timeZoneId: 'Europe/London',
  address: 'Montague Street, Bloomsbury, London WC1B'
});

describe('Handing a booking to the phone’s own apps', () => {
  it('a place with a pin opens on the pin, labelled with its name', () => {
    expect(mapsUrl(hotel)).toBe('geo:51.520700,-0.126200?q=51.520700,-0.126200(The%20Bloomsbury%20Rooms)');
  });

  it('a place with only an address is searched for by its words', () => {
    const typed = place({
      name: 'the bakery',
      city: '',
      country: '',
      timeZoneId: 'UTC',
      address: '12 Rue Cler, Paris'
    });
    expect(mapsUrl(typed)).toBe('geo:0,0?q=12%20Rue%20Cler%2C%20Paris');
    expect(placeWords(hotel)).toBe('Montague Street, Bloomsbury, London WC1B');
  });

  it('a phone number keeps only what a dialer reads', () => {
    expect(phoneUrl('+44 (0)20 7946 0000')).toBe('tel:+442079460000');
    expect(phoneUrl('020 7946 0000')).toBe('tel:02079460000');
    expect(phoneUrl('ask at the desk')).toBeNull();
    expect(phoneUrl(null)).toBeNull();
  });

  it('a website is made whole, and anything that is not one is refused', () => {
    expect(websiteUrl('hotel.example/manage')).toBe('https://hotel.example/manage');
    expect(websiteUrl('http://hotel.example')).toBe('http://hotel.example/');
    expect(websiteUrl('javascript:alert(1)')).toBeNull();
    expect(websiteUrl('intent://scan#Intent;end')).toBeNull();
    expect(websiteUrl('two words')).toBeNull();
    expect(websiteLabel('https://hotel.example/manage/')).toBe('hotel.example/manage');
  });
});

describe('Flight status', () => {
  it('is FlightAware’s page for the airline code and number, and nothing for a typo', () => {
    expect(flightStatusUrl('BA', '286')).toBe('https://www.flightaware.com/live/flight/BA286');
    expect(flightStatusUrl('u2', '8003a')).toBe('https://www.flightaware.com/live/flight/U28003A');
    expect(flightStatusUrl('B', 'x')).toBeNull();
  });
});
