import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { stdin, stdout } from 'node:process';
import { createInterface } from 'node:readline';
import type { Interface } from 'node:readline';
import { AppModule } from '../app.module';
import { AdminService } from './admin.service';

const MIN_PASSWORD_LENGTH = 8;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function createPrompt(
  rl: Interface,
): (prompt: string) => Promise<string | null> {
  const lines = rl[Symbol.asyncIterator]();

  return async (prompt: string) => {
    stdout.write(prompt);

    const next = await lines.next();

    return next.done ? null : next.value;
  };
}

async function main(): Promise<void> {
  const logger = new Logger('CreateAdminScript');
  const rl = createInterface({ input: stdin, output: stdout });
  const ask = createPrompt(rl);

  let email: string;
  let password: string;

  try {
    const emailAnswer = await ask('Admin email: ');

    if (emailAnswer === null) {
      logger.error('No input received. Admin creation cancelled.');
      process.exitCode = 1;
      return;
    }

    email = emailAnswer.trim().toLowerCase();

    if (!EMAIL_PATTERN.test(email)) {
      logger.error('Invalid email address.');
      process.exitCode = 1;
      return;
    }

    while (true) {
      const passwordAnswer = await ask(
        `Password (min ${MIN_PASSWORD_LENGTH} characters, visible as you type): `,
      );

      if (passwordAnswer === null) {
        logger.error('No input received. Admin creation cancelled.');
        process.exitCode = 1;
        return;
      }

      if (passwordAnswer.length < MIN_PASSWORD_LENGTH) {
        logger.error(
          `Password must be at least ${MIN_PASSWORD_LENGTH} characters. Please try again.`,
        );
        continue;
      }

      const confirmationAnswer = await ask('Confirm password: ');

      if (confirmationAnswer === null) {
        logger.error('No input received. Admin creation cancelled.');
        process.exitCode = 1;
        return;
      }

      if (passwordAnswer !== confirmationAnswer) {
        logger.error('Passwords do not match. Please try again.');
        continue;
      }

      password = passwordAnswer;
      break;
    }
  } finally {
    rl.close();
  }

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });

  try {
    const adminService = app.get(AdminService);
    const result = await adminService.createOrPromote(email, password);

    console.log(
      result === 'created'
        ? `Created admin user ${email}.`
        : `Promoted existing user ${email} to ADMIN.`,
    );
  } finally {
    await app.close();
  }
}

void main().catch((error: unknown) => {
  const logger = new Logger('CreateAdminScript');
  logger.error(
    error instanceof Error ? error.message : 'Could not create the admin user.',
  );
  process.exitCode = 1;
});
