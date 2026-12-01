import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { stdin, stdout } from 'node:process';
import { createInterface } from 'node:readline';
import type { Interface } from 'node:readline';
import { AppModule } from '../app.module';
import { AdminService } from './admin.service';

const MIN_PASSWORD_LENGTH = 8;

function ask(rl: Interface, prompt: string): Promise<string> {
  return new Promise((resolve) => rl.question(prompt, resolve));
}

async function askHidden(prompt: string): Promise<string> {
  const rl = createInterface({ input: stdin, output: stdout, terminal: true });
  const internal = rl as unknown as {
    _writeToOutput: (text: string) => void;
  };
  internal._writeToOutput = () => undefined;
  stdout.write(prompt);

  return new Promise((resolve) => {
    rl.question('', (answer) => {
      rl.close();
      stdout.write('\n');
      resolve(answer);
    });
  });
}

async function main(): Promise<void> {
  const logger = new Logger('CreateAdminScript');

  const emailPrompt = createInterface({ input: stdin, output: stdout });
  let email: string;

  try {
    email = (await ask(emailPrompt, 'Admin email: ')).trim().toLowerCase();
  } finally {
    emailPrompt.close();
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    logger.error('Invalid email address.');
    process.exitCode = 1;
    return;
  }

  const password = await askHidden(
    `Password (min ${MIN_PASSWORD_LENGTH} chars): `,
  );
  const confirmation = await askHidden('Confirm password: ');

  if (password.length < MIN_PASSWORD_LENGTH) {
    logger.error(
      `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
    );
    process.exitCode = 1;
    return;
  }

  if (password !== confirmation) {
    logger.error('Passwords do not match.');
    process.exitCode = 1;
    return;
  }

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });

  try {
    const adminService = app.get(AdminService);
    const result = await adminService.createOrPromote(email, password);

    logger.log(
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
