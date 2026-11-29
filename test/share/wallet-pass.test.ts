import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { passFlights, readWalletPass } from '../../src/share/wallet-pass';
import { date, t } from '../helpers';

const today = date(2026, 10, 22);
const pkpass = (pass: object) =>
  zipSync({ 'pass.json': strToU8(JSON.stringify(pass)), 'icon.png': new Uint8Array([1, 2, 3]) });

describe('Wallet passes', () => {
  it('a boarding pass gives its barcode’s flight, with the times its fields print', () => {
    const bytes = pkpass({
      formatVersion: 1,
      organizationName: 'British Airways',
      relevantDate: '2026-05-14T15:35-07:00',
      barcodes: [
        {
          format: 'PKBarcodeFormatAztec',
          message: 'M1ELLISON/MARA        EK7QH2P SFOLHRBA 0286 134J011K0012 100'
        }
      ],
      boardingPass: {
        transitType: 'PKTransitTypeAir',
        primaryFields: [
          { key: 'origin', label: 'San Francisco', value: 'SFO' },
          { key: 'destination', label: 'London', value: 'LHR' }
        ],
        auxiliaryFields: [
          { key: 'departs', label: 'Departs', value: '2026-05-14T23:20:00Z' },
          { key: 'arrives', label: 'Arrives', value: '10:55' },
          { key: 'gate', label: 'Gate', value: 'A6' }
        ]
      }
    });
    const pass = readWalletPass(bytes)!;
    expect(pass.organization).toBe('British Airways');
    const [flight] = passFlights(pass, today);
    expect(flight!.designator).toBe('BA286');
    expect(flight!.origin).toBe('SFO');
    expect(flight!.destination).toBe('LHR');
    expect(flight!.date).toEqual(date(2026, 5, 14));
    // 23:20 UTC is 16:20 at San Francisco.
    expect(flight!.departs).toEqual(t('16:20'));
    expect(flight!.arrives).toEqual(t('10:55'));
    expect(flight!.seat).toBe('11K');
    expect(flight!.cabin).toBe('Business');
  });

  it('a pass without a readable barcode is read from its fields', () => {
    const pass = readWalletPass(
      pkpass({
        relevantDate: '2026-06-02T08:15+02:00',
        boardingPass: {
          transitType: 'PKTransitTypeAir',
          headerFields: [{ key: 'flight', label: 'Flight', value: 'LH 1234' }],
          primaryFields: [
            { key: 'from', label: 'Frankfurt', value: 'FRA' },
            { key: 'to', label: 'Lisbon', value: 'LIS' }
          ],
          secondaryFields: [{ key: 'seat', label: 'Seat', value: '14c' }]
        }
      })
    )!;
    const [flight] = passFlights(pass, today);
    expect(flight!.designator).toBe('LH1234');
    expect(flight!.date).toEqual(date(2026, 6, 2));
    expect(flight!.departs).toBeNull();
    expect(flight!.seat).toBe('14C');
  });

  it('a concert ticket or a train pass is not a flight, and a zip without a pass is no pass', () => {
    const concert = readWalletPass(
      pkpass({ eventTicket: { primaryFields: [{ key: 'event', value: 'Fado night' }] } })
    )!;
    expect(passFlights(concert, today)).toEqual([]);
    const train = readWalletPass(pkpass({ boardingPass: { transitType: 'PKTransitTypeTrain' } }))!;
    expect(passFlights(train, today)).toEqual([]);
    expect(readWalletPass(zipSync({ 'other.json': strToU8('{}') }))).toBeNull();
    expect(readWalletPass(strToU8('{"format":"waymark"}'))).toBeNull();
  });
});
