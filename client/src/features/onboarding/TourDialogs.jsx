import { Link } from 'react-router-dom';
import { Button } from '../../components/ui/Button.jsx';
import { Dialog } from '../../components/ui/Dialog.jsx';
import { buttonStyles } from '../../components/ui/styles.js';

/** First sign-in (offer to start) or coming back to an unfinished tour (offer to continue). Escape means "not now". */
export function WelcomeDialog({ open, resume, tourTitle, stepNumber, total, onStart, onDecline }) {
  return (
    <Dialog
      open={open}
      onClose={onDecline}
      title={resume ? 'Welcome back' : 'Welcome aboard!'}
      description={resume
        ? `You stopped the ${tourTitle.toLowerCase()} at step ${stepNumber} of ${total}. Carry on from there?`
        : 'We’re glad you’re here. Take a quick tour to see where everything is and what you can do on this platform. It takes about two minutes.'}
      actions={(
        <>
          <Button variant="secondary" size="lg" onClick={onDecline}>{resume ? 'Not now' : 'Explore on my own'}</Button>
          <Button size="lg" onClick={onStart}>{resume ? 'Continue tour' : 'Start tour'}</Button>
        </>
      )}
    >
      {resume ? null : <p className="text-sm text-ink-muted">You can take the tour again whenever you like from <span className="font-medium text-ink">Help</span>.</p>}
    </Dialog>
  );
}

/** The last step: say it is done, and where to go next. */
export function CompletionDialog({ open, onClose }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="You’re all set"
      description="That is everything you need to get started. Your applications, schemes and profile are all one click from the top of the page."
      actions={(
        <>
          <Button variant="secondary" size="lg" onClick={onClose}>Done</Button>
          <Link to="/schemes" onClick={onClose} className={buttonStyles({ size: 'lg' })}>Find a scheme</Link>
        </>
      )}
    >
      <p className="text-sm text-ink-muted">Want to see the tour again? Open <span className="font-medium text-ink">Help</span> at any time.</p>
    </Dialog>
  );
}
