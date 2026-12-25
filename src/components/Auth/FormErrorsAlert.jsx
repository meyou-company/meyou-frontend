/** Always mounted, so that the first errors are announced too; the visible texts stay at their fields. */
export default function FormErrorsAlert({ report }) {
  return (
    <div className="sr-only" role="alert">
      {report.messages.map((message) => (
        <p key={`${report.attempt} ${message}`}>{message}</p>
      ))}
    </div>
  );
}
