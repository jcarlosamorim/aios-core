/**
 * Integration Tests for Contextual Greeting System
 *
 * End-to-end testing of:
 * - All 3 session types
 * - Git configured vs unconfigured
 * - Command visibility filtering
 * - Fallback scenarios
 * - Backwards compatibility
 */

const GreetingBuilder = require('../../.aios-core/development/scripts/greeting-builder');
const ContextDetector = require('../../.aios-core/core/session/context-detector');
const GitConfigDetector = require('../../.aios-core/infrastructure/scripts/git-config-detector');

// Mock external dependencies at the boundary
jest.mock('../../.aios-core/core/session/context-detector');
jest.mock('../../.aios-core/infrastructure/scripts/git-config-detector');
jest.mock('../../.aios-core/infrastructure/scripts/project-status-loader', () => ({
  loadProjectStatus: jest.fn(),
  formatStatusDisplay: jest.fn(),
}));
jest.mock('../../.aios-core/core/config/config-resolver', () => ({
  resolveConfig: jest.fn(() => ({
    config: { user_profile: 'advanced' },
    warnings: [],
    legacy: false,
  })),
}));
jest.mock('../../.aios-core/development/scripts/greeting-preference-manager', () => {
  return jest.fn().mockImplementation(() => ({
    getPreference: jest.fn().mockReturnValue('auto'),
    setPreference: jest.fn(),
    getConfig: jest.fn().mockReturnValue({}),
  }));
});

const { loadProjectStatus, formatStatusDisplay } = require('../../.aios-core/infrastructure/scripts/project-status-loader');

describe('Contextual Greeting Integration Tests', () => {
  let builder;
  let mockAgent;

  beforeEach(() => {
    jest.clearAllMocks();

    mockAgent = {
      name: 'TestAgent',
      icon: '🤖',
      persona_profile: {
        greeting_levels: {
          minimal: '🤖 TestAgent ready',
          named: '🤖 TestAgent (Tester) ready',
          archetypal: '🤖 TestAgent the Tester ready',
        },
      },
      persona: {
        role: 'Test automation expert',
      },
      commands: [
        { name: 'help', visibility: ['full', 'quick', 'key'], description: 'Show help' },
        { name: 'test', visibility: ['full', 'quick'], description: 'Run tests' },
        { name: 'build', visibility: ['full'], description: 'Build project' },
        { name: 'deploy', visibility: ['key'], description: 'Deploy to production' },
      ],
    };

    ContextDetector.mockImplementation(() => ({
      detectSessionType: jest.fn().mockReturnValue('new'),
    }));

    GitConfigDetector.mockImplementation(() => ({
      get: jest.fn().mockReturnValue({
        configured: true,
        type: 'github',
        branch: 'main',
      }),
    }));

    loadProjectStatus.mockResolvedValue({
      branch: 'main',
      modifiedFiles: ['file1.js', 'file2.js'],
      modifiedFilesTotalCount: 2,
      recentCommits: ['feat: add feature', 'fix: bug fix'],
      currentStory: 'STORY-123',
      isGitRepo: true,
    });
    formatStatusDisplay.mockReturnValue('Project Status Display');

    builder = new GreetingBuilder();
  });

  describe('End-to-End Greeting Generation', () => {
    test('should generate complete new session greeting', async () => {
      builder.contextDetector.detectSessionType.mockReturnValue('new');

      const greeting = await builder.buildGreeting(mockAgent, {});

      // New session: archetypal presentation, role description, project status, full commands, footer
      expect(greeting).toContain('TestAgent the Tester ready');
      expect(greeting).toContain('Test automation expert');
      expect(greeting).toContain('Project Status');
      expect(greeting).toContain('Available Commands');
      expect(greeting).toContain('help');
      expect(greeting).toContain('test');
      expect(greeting).toContain('build');
    });

    test('should generate complete existing session greeting', async () => {
      builder.contextDetector.detectSessionType.mockReturnValue('existing');

      const greeting = await builder.buildGreeting(mockAgent, {});

      // Existing session: named presentation (brief), no role, quick commands
      expect(greeting).toContain('TestAgent (Tester) ready');
      expect(greeting).not.toContain('Test automation expert');
      expect(greeting).toContain('Quick Commands');
      expect(greeting).toContain('help');
      expect(greeting).toContain('test');
      expect(greeting).not.toContain('build');
    });

    test('should generate complete workflow session greeting', async () => {
      builder.contextDetector.detectSessionType.mockReturnValue('workflow');

      const greeting = await builder.buildGreeting(mockAgent, {});

      // Workflow session: named presentation (focused), no role, key commands only
      expect(greeting).toContain('TestAgent (Tester) ready');
      expect(greeting).not.toContain('Test automation expert');
      expect(greeting).toContain('Key Commands');
      expect(greeting).toContain('help');
      expect(greeting).toContain('deploy');
      expect(greeting).not.toContain('test');
    });
  });

  describe('Backwards Compatibility', () => {
    test('should work with agents without visibility metadata', async () => {
      // Old agent format: commands without visibility arrays
      mockAgent.commands = [
        { name: 'help', description: 'Show help' },
        { name: 'test', description: 'Run tests' },
        { name: 'build', description: 'Build project' },
      ];

      const greeting = await builder.buildGreeting(mockAgent, {});

      // All commands should still appear regardless of session type
      expect(greeting).toContain('TestAgent');
      expect(greeting).toContain('help');
      expect(greeting).toContain('test');
      expect(greeting).toContain('build');
    });

    test('should fallback gracefully on component failures', async () => {
      // Simulate context detection failure
      builder.contextDetector.detectSessionType.mockImplementation(() => {
        throw new Error('Detection failed');
      });
      // Simulate project status failure
      loadProjectStatus.mockRejectedValue(new Error('Status load failed'));

      const greeting = await builder.buildGreeting(mockAgent, {});

      // Should still produce a valid greeting via fallback
      expect(greeting).toBeTruthy();
      expect(greeting).toContain('TestAgent');
    });
  });
});
