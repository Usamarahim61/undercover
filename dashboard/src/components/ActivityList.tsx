import type { ClaimActivity } from "../types";

export function ActivityList({
  activities,
}: Readonly<{ activities: ClaimActivity[] }>) {
  if (activities.length === 0) {
    return (
      <p className="empty-copy">
        Agent activity will appear here when work starts.
      </p>
    );
  }
  return (
    <ol
      aria-label="Claim activity"
      className="activity-list"
      aria-live="polite"
    >
      {activities.map((activity, index) => (
        <li key={`${activity.created_at}-${String(index)}`}>
          <span aria-hidden="true" className="activity-marker" />
          <div>
            <p>{activity.message}</p>
            <time dateTime={activity.created_at}>
              {new Date(activity.created_at).toLocaleTimeString("en-US", {
                hour: "numeric",
                minute: "2-digit",
              })}
            </time>
          </div>
        </li>
      ))}
    </ol>
  );
}
