// Mission settings that belong to one facility. The rules themselves are in game-core/mission-rules.
export const MISSIONS = Object.freeze({
  'forgotten-laboratory': Object.freeze({
    // The power fails when the middle of the Explorer is east of this door (the door itself leads east).
    powerFailureDoor: 'door-security',
  }),
});

export const missionFor = (facilityId) => MISSIONS[facilityId] ?? {};

// What the Operator is told when a card is missing.
const CARD_NAMES = { 'access-card': 'access card', 'access-card-2': 'extraction keycard' };
export const cardName = (cardId) => CARD_NAMES[cardId] ?? 'keycard';
