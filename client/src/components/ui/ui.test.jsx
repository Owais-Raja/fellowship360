import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { UnsavedChangesProvider } from '../UnsavedChangesProvider.jsx';
import { useRegisterUnsavedChanges } from '../unsavedChanges.js';
import { describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { Alert, Button, Dialog, EmptyState, ErrorState, ErrorSummary, Field, JourneyTracker, TaskList, Input, PageHeader, Select, SummaryList, Table, Tag, Td, Textarea, Th, buttonStyles } from './index.js';

describe('Button', () => {
  it('defaults to type="button" so it never submits a form by accident', () => {
    render(<Button>Save</Button>);
    expect(screen.getByRole('button', { name: 'Save' })).toHaveAttribute('type', 'button');
  });

  it('keeps the disabled attribute and the caller’s handlers', async () => {
    const onClick = vi.fn();
    render(<Button disabled onClick={onClick}>Submit</Button>);
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));
    expect(onClick).not.toHaveBeenCalled();
  });

  it('exposes the same look for links through buttonStyles()', () => {
    expect(buttonStyles({ variant: 'danger' })).toMatch(/bg-error/);
    expect(buttonStyles({ variant: 'tertiary', size: 'lg' })).not.toMatch(/px-5/);
  });
});

describe('Field', () => {
  it('connects label, hint and error to the control', () => {
    render(
      <Field id="income" label="Annual family income (INR)" hint="Total for the last financial year" error="Enter a number">
        <Input prefix="₹" inputMode="numeric" />
      </Field>
    );
    const input = screen.getByLabelText('Annual family income (INR)');
    expect(input).toHaveAttribute('id', 'income');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Total for the last financial year Enter a number');
    expect(screen.getByText('₹')).toHaveAttribute('aria-hidden', 'true');
  });

  it('marks optional fields and leaves valid controls without aria-invalid', () => {
    render(
      <Field label="Note" optional>
        <Textarea />
      </Field>
    );
    const textarea = screen.getByLabelText(/Note/);
    expect(textarea).not.toHaveAttribute('aria-invalid');
    expect(screen.getByText('(optional)')).toBeInTheDocument();
  });

  it('keeps a caller’s own aria-describedby alongside the field’s', () => {
    render(
      <>
        <p id="extra">Extra help</p>
        <Field label="Study mode" hint="As on your admission letter">
          <Select aria-describedby="extra"><option value="">Select…</option></Select>
        </Field>
      </>
    );
    expect(screen.getByLabelText('Study mode')).toHaveAccessibleDescription('Extra help As on your admission letter');
  });
});

describe('Tag and Alert', () => {
  it('always renders text, with the icon hidden from assistive technology', () => {
    render(<Tag tone="success" icon={<svg data-testid="icon" />}>Verified</Tag>);
    expect(screen.getByText('Verified')).toBeInTheDocument();
    expect(screen.getByTestId('icon').parentElement).toHaveAttribute('aria-hidden', 'true');
  });

  it('announces errors as alerts and leaves other tones silent unless asked', () => {
    const { rerender } = render(<Alert tone="error" title="Not saved">Check the fields.</Alert>);
    expect(screen.getByRole('alert')).toHaveTextContent('Not saved');
    rerender(<Alert tone="info">Correction mode</Alert>);
    expect(screen.queryByRole('alert')).toBeNull();
    rerender(<Alert tone="success" role="status">Saved</Alert>);
    expect(screen.getByRole('status')).toHaveTextContent('Saved');
  });
});

describe('State views', () => {
  it('shows the error, its reference and a retry', async () => {
    const onRetry = vi.fn();
    render(<ErrorState title="Schemes could not be loaded" error={{ message: 'Server error', requestId: 'req-1' }} onRetry={onRetry} />);
    expect(screen.getByRole('alert')).toHaveTextContent(/Schemes could not be loaded.*Server error.*Reference: req-1/);
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('renders an empty state without images', () => {
    const { container } = render(<EmptyState title="No applications yet">Choose a scheme.</EmptyState>);
    expect(screen.getByText('No applications yet')).toBeInTheDocument();
    expect(container.querySelector('img')).toBeNull();
  });
});

describe('Table', () => {
  it('has a caption and column headers', () => {
    render(
      <Table caption="Review queue" hideCaption>
        <thead><tr><Th>Reference</Th><Th numeric>Revision</Th></tr></thead>
        <tbody><tr><Td>app-1</Td><Td numeric>3</Td></tr></tbody>
      </Table>
    );
    expect(screen.getByRole('table', { name: 'Review queue' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Revision' })).toHaveAttribute('scope', 'col');
  });

  it('scrolls sideways through a keyboard-focusable, named region (WCAG 2.1.1)', () => {
    render(
      <Table caption="Ranked applications" hideCaption>
        <thead><tr><Th>Rank</Th></tr></thead>
        <tbody><tr><Td>1</Td></tr></tbody>
      </Table>
    );
    const region = screen.getByRole('region', { name: 'Ranked applications' });
    expect(region).toHaveAttribute('tabindex', '0');
    expect(region).toContainElement(screen.getByRole('table', { name: 'Ranked applications' }));
  });
});

describe('PageHeader', () => {
  it('renders one h1, the status and a back link', () => {
    render(
      <MemoryRouter>
        <PageHeader title="NFST application" status={<Tag>Draft</Tag>} back={{ to: '/applications', label: 'My applications' }} />
      </MemoryRouter>
    );
    expect(screen.getByRole('heading', { level: 1, name: 'NFST application' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'My applications' })).toHaveAttribute('href', '/applications');
  });

  describe('back link and unsaved edits', () => {
    function DirtyPage({ dirty }) {
      useRegisterUnsavedChanges(dirty);
      return <PageHeader title="NFST application" back={{ to: '/applications', label: 'My applications' }} />;
    }
    const renderPage = (dirty) => render(
      <MemoryRouter initialEntries={['/applications/1']}>
        <UnsavedChangesProvider>
          <Routes>
            <Route path="/applications/1" element={<DirtyPage dirty={dirty} />} />
            <Route path="/applications" element={<h1>All applications</h1>} />
          </Routes>
        </UnsavedChangesProvider>
      </MemoryRouter>
    );

    it('asks before leaving a page with unsaved edits, and stays when asked to', async () => {
      renderPage(true);
      await userEvent.click(screen.getByRole('link', { name: 'My applications' }));
      expect(screen.getByRole('heading', { name: 'Leave without saving?' })).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'All applications' })).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'Stay on this page' }));
      expect(screen.getByRole('heading', { level: 1, name: 'NFST application' })).toBeInTheDocument();
    });

    it('leaves once the user confirms', async () => {
      renderPage(true);
      await userEvent.click(screen.getByRole('link', { name: 'My applications' }));
      await userEvent.click(screen.getByRole('button', { name: 'Leave without saving' }));
      expect(screen.getByRole('heading', { name: 'All applications' })).toBeInTheDocument();
    });

    it('navigates straight away when nothing is unsaved', async () => {
      renderPage(false);
      await userEvent.click(screen.getByRole('link', { name: 'My applications' }));
      expect(screen.getByRole('heading', { name: 'All applications' })).toBeInTheDocument();
    });
  });
});

function ConfirmExample({ onConfirm }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Approve scrutiny</Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Approve scrutiny?"
        description="This is final."
        actions={(
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={() => { setOpen(false); onConfirm(); }}>Yes, approve</Button>
          </>
        )}
      />
    </>
  );
}

describe('Dialog', () => {
  it('opens labelled by its title, focuses itself, and returns focus to the opener on close', async () => {
    const onConfirm = vi.fn();
    render(<ConfirmExample onConfirm={onConfirm} />);
    const opener = screen.getByRole('button', { name: 'Approve scrutiny' });
    await userEvent.click(opener);
    const dialog = screen.getByRole('dialog', { name: 'Approve scrutiny?' });
    expect(dialog).toHaveAttribute('open');
    expect(dialog).toHaveAccessibleDescription('This is final.');
    expect(dialog).toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(dialog).not.toHaveAttribute('open');
    expect(opener).toHaveFocus();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('closes through onClose when the browser cancels it (Escape)', async () => {
    render(<ConfirmExample onConfirm={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Approve scrutiny' }));
    const dialog = screen.getByRole('dialog');
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    await vi.waitFor(() => expect(dialog).not.toHaveAttribute('open'));
  });
});

describe('ErrorSummary', () => {
  it('takes focus and links each problem to its field', () => {
    render(<ErrorSummary description="Check the form." errors={[{ href: '#auth-email', text: 'Email: Enter an email address' }]} />);
    const summary = screen.getByRole('alert');
    expect(summary).toHaveFocus();
    expect(summary).toHaveTextContent('There is a problem');
    expect(screen.getByRole('link', { name: 'Email: Enter an email address' })).toHaveAttribute('href', '#auth-email');
  });
});

describe('SummaryList', () => {
  it('renders terms and values as a description list', () => {
    const { container } = render(<SummaryList items={[{ term: 'Email', value: 'a@example.test', action: <a href="#e">Change</a> }]} />);
    expect(container.querySelector('dt')).toHaveTextContent('Email');
    expect(container.querySelector('dd')).toHaveTextContent('a@example.test');
    expect(screen.getByRole('link', { name: 'Change' })).toBeInTheDocument();
  });
});

describe('JourneyTracker', () => {
  const steps = [{ id: 'a', label: 'Prepare' }, { id: 'b', label: 'Submitted' }, { id: 'c', label: 'Under review' }];
  it('marks the current step and announces an action on it', () => {
    render(<JourneyTracker steps={steps} current={2} action="Correction needed" />);
    const current = screen.getByText('Under review').closest('li');
    expect(current).toHaveAttribute('aria-current', 'step');
    expect(current).toHaveTextContent('Correction needed');
    expect(screen.getByText('Prepare').closest('li')).toHaveTextContent('(done)');
  });
});

describe('TaskList', () => {
  it('renders each task with its link and status', () => {
    render(<MemoryRouter><TaskList items={[{ key: 'a', title: 'Your details', href: '#details', status: <Tag>Completed</Tag> }, { key: 'b', title: 'Submit', status: <Tag>Cannot start yet</Tag> }]} /></MemoryRouter>);
    expect(screen.getByRole('link', { name: 'Your details' })).toHaveAttribute('href', '#details');
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });
});
