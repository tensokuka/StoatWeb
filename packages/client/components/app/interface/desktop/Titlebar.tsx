import { Match, Show, Switch, createSignal } from "solid-js";
import { Motion, Presence } from "solid-motionone";

import { css } from "styled-system/css";
import { styled } from "styled-system/jsx";

import { useClientLifecycle } from "@revolt/client";
import { State, TransitionType } from "@revolt/client/Controller";
import { Button, Ripple, symbolSize, typography } from "@revolt/ui";

import MdBuild from "@material-symbols/svg-400/outlined/build.svg?component-solid";
import MdClose from "@material-symbols/svg-400/outlined/close.svg?component-solid";
import MdCollapseContent from "@material-symbols/svg-400/outlined/collapse_content.svg?component-solid";
import MdExpandContent from "@material-symbols/svg-400/outlined/expand_content.svg?component-solid";
import MdMinimize from "@material-symbols/svg-400/outlined/minimize.svg?component-solid";

import Wordmark from "../../../../public/assets/web/wordmark.svg?component-solid";
import { pendingUpdate } from "../../../../src/serviceWorkerInterface";

import { createConnectionNotice } from "./connectionNotice";

const isMacOS = navigator.platform.startsWith("Mac");
const isNative = !!window.native;

export function Titlebar() {
  const [isMaximised, setIsMaximised] = createSignal(
    isNative ? window.desktopConfig.get().windowState.isMaximised : false,
  );
  const { lifecycle } = useClientLifecycle();

  function isDisconnected() {
    return [
      State.Connecting,
      State.Disconnected,
      State.Reconnecting,
      State.Offline,
    ].includes(lifecycle.state());
  }

  // Only speak up if the connection stays down, not on every quick reconnect
  const showNotice = createConnectionNotice(isDisconnected);

  function maximise() {
    window.native.maximise();
    setIsMaximised((t) => !t);
  }

  return (
    <Show
      when={isNative && window.desktopConfig?.get().customFrame}
      fallback={<ConnectionNotice show={showNotice()} />}
    >
      <Base disconnected={showNotice()}>
        <Title
          macos={isMacOS}
          style={{
            "-webkit-user-select": "none",
            "-webkit-app-region": "drag",
          }}
        >
          <Wordmark
            class={css({
              height: "18px",
              marginBlockStart: "1px",
            })}
          />{" "}
          <Show when={import.meta.env.DEV}>
            <MdBuild {...symbolSize(16)} />
          </Show>
        </Title>
        <DragHandle
          macos={isMacOS && isNative}
          style={{
            "-webkit-user-select": "none",
            "-webkit-app-region": "drag",
          }}
        >
          <Show when={showNotice()}>
            <ConnectionStatus />
          </Show>
          <UpdateButton />
        </DragHandle>
        <Show when={!isMacOS}>
          <Action onClick={window.native.minimise}>
            <Ripple />
            <MdMinimize {...symbolSize(20)} />
          </Action>
          <Action onClick={maximise}>
            <Ripple />
            <Show
              when={isMaximised()}
              fallback={<MdExpandContent {...symbolSize(20)} />}
            >
              <MdCollapseContent {...symbolSize(20)} />
            </Show>
          </Action>
          <Action onClick={window.native.close}>
            <Ripple />
            <MdClose {...symbolSize(20)} />
          </Action>
        </Show>
      </Base>
    </Show>
  );
}

/**
 * Floating notice over the top of the app while the connection is down.
 * It overlays the page rather than pushing it down, so nothing shifts.
 */
function ConnectionNotice(props: { show: boolean }) {
  return (
    <NoticeAnchor>
      <Presence>
        <Show when={props.show}>
          <Motion.div
            class={noticePill}
            role="status"
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.2 }}
          >
            <ConnectionStatus />
            <UpdateButton />
          </Motion.div>
        </Show>
      </Presence>
    </NoticeAnchor>
  );
}

/**
 * Describes the current connection state, with a retry link where useful
 */
function ConnectionStatus() {
  const { lifecycle } = useClientLifecycle();

  const retry = (
    <a
      class={css({ cursor: "pointer" })}
      onClick={() => lifecycle.transition({ type: TransitionType.Retry })}
      style={{ "-webkit-app-region": "no-drag" }}
    >
      <strong> (reconnect now)</strong>
    </a>
  );

  return (
    <span>
      <Switch>
        <Match when={lifecycle.state() === State.Connecting}>Connecting</Match>
        <Match when={lifecycle.state() === State.Disconnected}>
          Disconnected
          {retry}
        </Match>
        <Match when={lifecycle.state() === State.Reconnecting}>
          Reconnecting
        </Match>
        <Match when={lifecycle.state() === State.Offline}>
          Device is offline
          {retry}
        </Match>
      </Switch>
    </span>
  );
}

/**
 * Offers to apply a downloaded update
 */
function UpdateButton() {
  return (
    <Show when={pendingUpdate()}>
      <div style={{ "-webkit-app-region": "no-drag" }}>
        <Button size="sm" onPress={pendingUpdate()}>
          Update
        </Button>
      </div>
    </Show>
  );
}

const NoticeAnchor = styled("div", {
  base: {
    position: "absolute",
    top: "var(--gap-md)",
    left: 0,
    right: 0,
    zIndex: 50,

    display: "flex",
    justifyContent: "center",
    pointerEvents: "none",
  },
});

const noticePill = css({
  pointerEvents: "auto",
  display: "flex",
  alignItems: "center",
  gap: "var(--gap-md)",
  maxWidth: "calc(100% - 2 * var(--gap-md))",
  paddingBlock: "var(--gap-sm)",
  paddingInline: "var(--gap-lg)",
  borderRadius: "var(--borderRadius-full)",
  boxShadow: "0 2px 8px rgba(0, 0, 0, 0.3)",
  color: "var(--md-sys-color-on-primary-container)",
  background: "var(--md-sys-color-primary-container)",
  ...typography.raw({ class: "label", size: "large" }),
});

const Base = styled("div", {
  base: {
    flexShrink: 0,
    height: "29px",
    userSelect: "none",

    display: "flex",
    alignItems: "center",

    fill: "var(--md-sys-color-on-surface)",
  },
  variants: {
    disconnected: {
      true: {
        color: "var(--md-sys-color-on-primary-container)",
        background: "var(--md-sys-color-primary-container)",
      },
      false: {
        color: "var(--md-sys-color-outline)",
        background: "var(--md-sys-color-surface-container-high)",
      },
    },
  },
});

const Title = styled("div", {
  base: {
    display: "flex",
    gap: "var(--gap-md)",
    alignItems: "center",
    paddingInlineStart: "var(--gap-md)",

    color: "var(--md-sys-color-on-surface)",
    ...typography.raw({ class: "title", size: "small" }),
  },
  variants: {
    macos: {
      true: {
        order: 1,
        paddingInlineEnd: "var(--gap-md)",
      },
    },
  },
});

const DragHandle = styled("div", {
  base: {
    flexGrow: 1,
    height: "100%",

    display: "flex",
    gap: "var(--gap-md)",
    alignItems: "center",
    paddingInlineStart: "var(--gap-md)",

    ...typography.raw({ class: "label", size: "large" }),
  },
  variants: {
    macos: {
      true: {
        marginInlineStart: "70px",
      },
    },
  },
});

const Action = styled("a", {
  base: {
    cursor: "pointer",
    position: "relative",

    display: "grid",
    placeItems: "center",

    height: "100%",
    aspectRatio: "3/2",
  },
});
