# Contributing Guidelines

Welcome to the Event Ticketing and Booking Platform project.

This document explains how contributors should organise their work, create branches, submit changes and collaborate effectively.

All contributors are expected to follow these guidelines.

## 1. Before You Start

Ensure you have:

- Node.js 22.13 or later.
- npm.
- Git installed.
- A GitHub account with access to this repository.
- Visual Studio Code or another suitable editor.

Clone the repository:

```bash
git clone https://github.com/sunday14838/Event_Ticketing_and_Booking--Group101_Capstone_Project.git
```

Enter the project directory:

```bash
cd Event_Ticketing_and_Booking--Group101_Capstone_Project
```

Install dependencies:

```bash
npm ci
```

## 2. Keep Your Local Main Branch Updated

Before starting a new task, switch to `main`:

```bash
git switch main
```

Pull the latest changes:

```bash
git pull origin main
```

Never begin a new task from an outdated branch.

## 3. Create a Branch for Your Assigned Task

Every contributor must create a separate branch for their assigned task.

Use:

```text
feature/<task-name>
```

Examples:

```text
feature/event-management
feature/ticket-booking
feature/event-search
feature/user-authentication
feature/payment-integration
feature/waitlist-management
```

Create your branch:

```bash
git switch -c feature/<task-name>
```

Do not work directly on `main`.

## 4. Work Within Your Assigned Responsibility

- Work only on your assigned feature or task.
- Avoid modifying unrelated modules.
- Follow the existing project architecture.
- Communicate with the team lead before making significant architectural changes.
- Do not overwrite another contributor's work.
- Keep your changes small and focused.

## 5. Coding Standards

All contributors should:

- Use modern JavaScript with ES Modules.
- Write readable, maintainable code.
- Use meaningful variable and function names.
- Validate inputs.
- Handle errors appropriately.
- Avoid unnecessary dependencies.
- Keep business logic inside the appropriate architectural layer.
- Write automated tests for new functionality.

Money must be represented using whole smallest currency units, such as kobo or cents, rather than floating-point decimal values.

## 6. Testing Your Changes

Before pushing your work, run:

```bash
npm test
```

For Build 1 demonstrations:

```bash
npm run demo
```

For the booking lookup benchmark:

```bash
npm run benchmark
```

Do not submit changes that you know are broken.

## 7. Commit Your Changes

Use clear and descriptive commit messages.

Examples:

```bash
git add .
git commit -m "feat: add event management"
```

Other commit prefixes:

- `feat:` New functionality.
- `fix:` Bug fixes.
- `docs:` Documentation changes.
- `test:` Test additions or changes.
- `refactor:` Code restructuring.
- `chore:` Maintenance and configuration.

## 8. Push Your Branch

Push your branch to GitHub:

```bash
git push -u origin feature/<task-name>
```

For subsequent pushes:

```bash
git push
```

## 9. Create a Pull Request

On GitHub:

1. Open the repository.
2. Select your newly pushed branch.
3. Click **Compare & pull request**.
4. Set the base branch to `main`.
5. Set the compare branch to your feature branch.
6. Provide a descriptive title and explanation.
7. Submit the Pull Request.

Your Pull Request should explain:

- What you implemented.
- Why the change was necessary.
- Which files or modules were affected.
- How you tested your changes.
- Any known limitations or outstanding issues.

## 10. Pull Request Rules

- Every change must enter `main` through a Pull Request.
- Do not push directly to `main`.
- Required GitHub Actions checks must pass.
- Address review feedback before merging.
- Do not merge a Pull Request with unresolved conflicts.
- The team lead coordinates final integration.

## 11. Handling Merge Conflicts

If your branch becomes outdated, coordinate with the team lead before integrating the latest `main` changes.

Do not force-push or overwrite shared work without permission.

## 12. Security Rules

Never commit:

- Passwords.
- API keys.
- Access tokens.
- Private credentials.
- `.env` files.
- Personal or sensitive information.

Use environment variables for secrets and provide only safe examples in `.env.example`.

## 13. Communication

Contributors should communicate:

- When they start an assigned task.
- When implementation is complete.
- When a Pull Request is ready for review.
- When they encounter blockers.
- When they need architectural clarification.

The goal is to maintain a collaborative, organised and reliable development process.

Thank you for contributing!