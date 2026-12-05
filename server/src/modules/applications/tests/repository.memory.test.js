import { describe } from 'vitest';
import { createMemoryApplicationsRepository } from '../applications.repository.memory.js';
import { defineRepositoryContract } from './repositoryContract.js';

describe('memory applications repository contract', () => {
  defineRepositoryContract(async () => createMemoryApplicationsRepository());
});
