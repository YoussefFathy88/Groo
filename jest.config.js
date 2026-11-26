module.exports = {
  preset: 'jest-expo',
  // Sub-agent worktrees live in .claude/worktrees; their tests are not this checkout's.
  testPathIgnorePatterns: ['/node_modules/', '/\.claude/'],
  modulePathIgnorePatterns: ['/\.claude/'],
};
