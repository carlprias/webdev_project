import Spinner from './Spinner';

export default function Button({ variant = 'primary', block = false, small = false, loading = false, disabled, children, className = '', type = 'button', ...rest }) {
  const classes = ['btn', `btn-${variant}`, block && 'btn-block', small && 'btn-sm', className].filter(Boolean).join(' ');
  return (
    <button type={type} className={classes} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {loading && <Spinner label="Working" />}
      {children}
    </button>
  );
}
