import { buttonStyles } from './styles.js';

/**
 * Button with the shared look. Defaults to type="button" so it never submits a
 * form by accident; pass type="submit" explicitly.
 *
 * Variants: primary (one per view), secondary, danger (irreversible negative
 * actions only), tertiary (looks like a link). Sizes: sm (dense officer UI),
 * md (default), lg (applicant primary actions, 44px).
 *
 * For a link that looks like a button use buttonStyles() on the <Link>.
 */
export function Button({ variant = 'primary', size = 'md', fullWidth = false, className, type = 'button', ...props }) {
  return <button type={type} className={buttonStyles({ variant, size, fullWidth, className })} {...props} />;
}
