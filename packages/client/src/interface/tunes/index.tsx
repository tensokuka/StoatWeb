import { JSX } from "solid-js";

import { Flagged } from "@revolt/client/FeatureFlags";
import { Navigate } from "@revolt/routing";

import { ArtistPage } from "./ArtistPage";
import { JobPage } from "./JobPage";
import { QueuePage } from "./QueuePage";
import { SearchPage } from "./SearchPage";

/**
 * Tunes pages exist only while the `tunes` flag is on
 */
function Gate(props: { children: JSX.Element }) {
  return (
    <Flagged flag="tunes" waitUntilKnown fallback={<Navigate href="/app" />}>
      {props.children}
    </Flagged>
  );
}

export const Tunes = {
  Search: () => (
    <Gate>
      <SearchPage />
    </Gate>
  ),
  Queue: () => (
    <Gate>
      <QueuePage />
    </Gate>
  ),
  Artist: () => (
    <Gate>
      <ArtistPage />
    </Gate>
  ),
  Job: () => (
    <Gate>
      <JobPage />
    </Gate>
  ),
};
