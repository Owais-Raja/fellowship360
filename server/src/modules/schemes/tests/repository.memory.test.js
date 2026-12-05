import { describe } from 'node:test';
import { createInMemoryRepository } from '../schemes.repository.memory.js';
import { defineRepositoryContract } from './repositoryContract.js';

describe('in-memory repository contract', () => {
  defineRepositoryContract(async () => createInMemoryRepository());
});
