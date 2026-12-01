import { cleanGroupName, GROUP_NAME_MAX } from './groupName';

describe('cleanGroupName', () => {
  it('trims and collapses spaces', () => {
    expect(cleanGroupName('  The   Squad ')).toBe('The Squad');
  });
  it('rejects empty and blank names', () => {
    expect(cleanGroupName('')).toBeNull();
    expect(cleanGroupName('   ')).toBeNull();
  });
  it('allows exactly the max and rejects one more', () => {
    expect(cleanGroupName('a'.repeat(GROUP_NAME_MAX))).not.toBeNull();
    expect(cleanGroupName('a'.repeat(GROUP_NAME_MAX + 1))).toBeNull();
  });
  it('counts Arabic letters as characters', () => {
    expect(cleanGroupName('ش'.repeat(GROUP_NAME_MAX))).not.toBeNull();
  });
});
