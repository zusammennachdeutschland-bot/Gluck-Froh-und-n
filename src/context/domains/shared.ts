/**
 * Module-level mutable queues shared by the storage updaters.
 * They must live outside React state: the queue chains across renders
 * (read-modify-write serialisation for lessons / payments / students).
 * Previously `let lessonSyncQueue` etc. at the top of AppContext.tsx.
 */
export const syncQueues: {
  lesson: Promise<void>;
  payment: Promise<void>;
  student: Promise<void>;
} = {
  lesson: Promise.resolve(),
  payment: Promise.resolve(),
  student: Promise.resolve(),
};
