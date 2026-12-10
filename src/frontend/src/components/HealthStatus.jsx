export default function HealthStatus({ state, message }) {
  return (
    <div className={`health-status health-status--${state}`} role="status" aria-live="polite">
      <span className="health-status__indicator" aria-hidden="true" />
      <span>{message}</span>
    </div>
  );
}
