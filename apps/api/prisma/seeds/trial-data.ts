import { EquipmentType, ServiceOutcome } from '../../generated/prisma/client';
import { RoleName } from '../../src/roles/enums/role-name.enum';

import { SampleAsset, SamplePhoto } from './sample-data';

// Data for the AirTracer practical trial (in-person, task-based sessions).
// Every name, serial and visit is fictional. Times are UTC and fall mid-
// morning in the Philippines, so the dates read the same in UTC and PHT.

// The in-person practical trial: every participant gets their own account
// and their own unit, so each session starts from the same screens.
// Number 00 is the pilot session; 01 onwards are participants.
export const PARTICIPANTS_PER_ROLE = 10;

// The visit dates the task sheets refer to.
export const VISIT_1_DATE = '2026-09-15';
export const VISIT_2_DATE = '2026-10-20';

export type TrialRole = 'Technician' | 'Owner';
export type TrialUse = 'Pilot' | 'Participant';

export interface TrialUser {
  email: string;
  firstName: string;
  lastName: string;
  role: RoleName;
  // Env var holding the password. Accounts without one get a random
  // password that is never shown, so nobody can sign in as them.
  passwordEnv: string | null;
  purpose: string;
}

export interface TrialUnit {
  // Participant code used on the task sheet, checklist, form and recordings.
  code: string;
  role: TrialRole;
  use: TrialUse;
  serialNumber: string;
  // Key into TRIAL_USERS: the account the participant signs in with.
  accountKey: string;
  // Key into TRIAL_USERS: the account that owns the unit.
  ownerKey: string;
  // Serial the owner enters in Task O5; unique so registrations never clash.
  o5Serial: string | null;
}

// Accounts the old remote design shared between participants. Their
// passwords were published in the forms, so the seed deactivates them.
export const RETIRED_EMAILS = [
  'technician.demo@airtracer.local',
  'owner.demo@airtracer.local',
];

const pad = (n: number) => String(n).padStart(2, '0');

function participantNumbers(): number[] {
  return Array.from({ length: PARTICIPANTS_PER_ROLE + 1 }, (_, n) => n);
}

function useOf(n: number): TrialUse {
  return n === 0 ? 'Pilot' : 'Participant';
}

function buildTrialUsers(): Record<string, TrialUser> {
  const users: Record<string, TrialUser> = {
    unitsOwner: {
      email: 'units.owner@airtracer.local',
      firstName: 'Sample',
      lastName: 'Owner',
      role: RoleName.OWNER,
      passwordEnv: 'TRIAL_UNITS_OWNER_PASSWORD',
      purpose:
        'Researchers only; owns the technician units and prints their labels',
    },
    anaCruz: {
      email: 'ana.cruz@airtracer.local',
      firstName: 'Ana',
      lastName: 'Cruz',
      role: RoleName.TECHNICIAN,
      passwordEnv: null,
      purpose: 'Fictional author of visit 1; never signs in',
    },
    markReyes: {
      email: 'mark.reyes@airtracer.local',
      firstName: 'Mark',
      lastName: 'Reyes',
      role: RoleName.TECHNICIAN,
      passwordEnv: null,
      purpose: 'Fictional author of visit 2; never signs in',
    },
  };

  for (const n of participantNumbers()) {
    const id = pad(n);

    users[`t${id}`] = {
      email: `t${id}@airtracer.com`,
      firstName: 'Participant',
      lastName: `T${id}`,
      role: RoleName.TECHNICIAN,
      passwordEnv: 'TRIAL_TECHNICIAN_PASSWORD',
      purpose: `${useOf(n)} technician P-T${id}`,
    };
    users[`o${id}`] = {
      email: `o${id}@airtracer.com`,
      firstName: 'Participant',
      lastName: `O${id}`,
      role: RoleName.OWNER,
      passwordEnv: 'TRIAL_OWNER_PASSWORD',
      purpose: `${useOf(n)} owner P-O${id}; owns TRIAL-O${id}`,
    };
  }

  return users;
}

export const TRIAL_USERS = buildTrialUsers();

// Technician units are owned by the researchers' account, so a technician
// participant cannot change the unit. Each owner participant owns theirs.
export function trialUnits(): TrialUnit[] {
  const units: TrialUnit[] = [];

  for (const n of participantNumbers()) {
    const id = pad(n);

    units.push({
      code: `P-T${id}`,
      role: 'Technician',
      use: useOf(n),
      serialNumber: `TRIAL-T${id}`,
      accountKey: `t${id}`,
      ownerKey: 'unitsOwner',
      o5Serial: null,
    });
  }

  for (const n of participantNumbers()) {
    const id = pad(n);

    units.push({
      code: `P-O${id}`,
      role: 'Owner',
      use: useOf(n),
      serialNumber: `TRIAL-O${id}`,
      accountKey: `o${id}`,
      ownerKey: `o${id}`,
      o5Serial: `EVAL-O${id}`,
    });
  }

  return units;
}

// Same unit and history for every trial unit: one issue, two providers.
// Visit 1 finds the problem and asks for a follow-up; visit 2, by a
// different technician, carries out that follow-up and resolves it.
export function buildTrialAsset(
  unit: TrialUnit,
  qrToken: string,
  visit1Photo: Omit<SamplePhoto, 'uploadedAt'>,
): SampleAsset {
  return {
    equipmentType: EquipmentType.WALL_MOUNTED_SPLIT,
    brand: 'Daikin',
    model: 'FTKF25',
    serialNumber: unit.serialNumber,
    refrigerant: 'R32',
    capacity: 1.0,
    capacityUnit: 'HP',
    installationDate: '2026-03-01T00:00:00.000Z',
    location: 'Bedroom',
    createdAt: '2026-03-02T01:00:00.000Z',
    qrGeneratedAt: '2026-03-02T01:05:00.000Z',
    qrToken,
    locationChange: null,
    deactivatedAt: null,
    serviceRecords: [
      {
        technician: 'anaCruz',
        recordedAt: `${VISIT_1_DATE}T04:30:00.000Z`,
        serviceDate: `${VISIT_1_DATE}T02:00:00.000Z`,
        serviceType: 'Inspection',
        description:
          'Inspection after the owner reported water dripping from the indoor unit and weak cooling.',
        outcome: ServiceOutcome.FOLLOW_UP_NEEDED,
        suctionPressure: 118,
        dischargePressure: 330,
        current: 4.8,
        voltage: 228,
        returnAirTemp: 28,
        supplyAirTemp: 21,
        findings:
          'Drain line clogged, so water overflows from the indoor unit. Air filter heavily dusty, reducing airflow. Temperature split is 7 °C (normal is about 10–12 °C).',
        recommendations:
          'Return for a full drain-line flush and indoor coil cleaning.',
        clientRequestId: null,
        voided: null,
        photos: [
          { ...visit1Photo, uploadedAt: `${VISIT_1_DATE}T04:40:00.000Z` },
        ],
      },
      {
        technician: 'markReyes',
        recordedAt: `${VISIT_2_DATE}T05:00:00.000Z`,
        serviceDate: `${VISIT_2_DATE}T02:30:00.000Z`,
        serviceType: 'Corrective Maintenance',
        description:
          'Follow-up to the 15 Sep 2026 inspection: full drain-line flush, indoor coil cleaning and filter cleaning.',
        outcome: ServiceOutcome.RESOLVED,
        suctionPressure: 124,
        dischargePressure: 350,
        current: 4.3,
        voltage: 230,
        returnAirTemp: 27,
        supplyAirTemp: 15,
        findings:
          'Drain flowing freely; no water leak. Filter and coil clean. Temperature split back to 12 °C.',
        recommendations: 'Recheck the filter and drain at the next visit.',
        clientRequestId: null,
        voided: null,
      },
    ],
  };
}
