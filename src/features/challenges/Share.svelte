<script lang="ts">
  import Button from '../../shared/ui/Button.svelte';
  import { downloadFile } from '../../shared/download';
  import { LIMITS, type Plan } from './format';
  import { shareAddress } from './transport';
  import { drawQR } from './qr';
  import licence from './qr-license.txt?raw';

  export let plan: Plan;
  let field: HTMLInputElement;
  let message = '';
  let failed = false;
  $: address = shareAddress(plan);

  function render(canvas: HTMLCanvasElement, url: string) {
    let modules: number;
    const update = (value: string) => {
      try { modules = drawQR(canvas, value); }
      catch { failed = true; }
    };
    update(url);
    // Keep whole modules on the device pixel grid, including after zoom or
    // column changes. The source matrix and four-module border stay intact.
    const figure = canvas.parentElement!;
    function fit() {
      if (!modules) return;
      const available = Math.min(392, figure.clientWidth);
      const ratio = window.devicePixelRatio || 1;
      const pitch = Math.floor(available * ratio / modules);
      canvas.style.width = (pitch ? pitch * modules / ratio : available) + 'px';
    }
    const observer = new ResizeObserver(fit);
    observer.observe(figure);
    window.addEventListener('resize', fit);
    return {
      update(value: string) { update(value); fit(); },
      destroy() { observer.disconnect(); window.removeEventListener('resize', fit); }
    };
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(address.url);
      message = 'Link copied.';
    } catch {
      field.focus();
      field.select();
      message = 'Link selected. Copy with Ctrl+C, Command+C or the device Copy command.';
    }
  }
  async function share() {
    try { await navigator.share({ url: address.url }); }
    catch { message = 'Sharing closed. You can still copy the link.'; }
  }
  function exportPlan() {
    downloadFile('eng-trainer-challenge.json', [JSON.stringify(plan)], 'application/json;charset=utf-8');
  }
</script>

<section class="challenge-panel">
  <h2>Share this plan</h2>
  <p>The title and steps above travel with this copy, including imported text and translation. Anyone with it can read and redistribute it. It is unencrypted and cannot be revoked. Your progress stays private.</p>
  <div class="sharing">
    <div class="share-tools">
      {#if address.url}
        <label>Challenge link <input bind:this={field} readonly value={address.url} /></label>
        <div class="actions">
          <Button variant="primary" onClick={copy}>Copy link</Button>
          {#if typeof navigator.share === 'function'}<Button onClick={share}>Share…</Button>{/if}
        </div>
        <p class="muted">{address.length} of {LIMITS.url} URL characters</p>
        {#if address.length > LIMITS.qr}
          <p class="warning">Too long for a clear QR code. Shorten to {LIMITS.qr} characters, copy the link or send the file.</p>
        {:else if failed}
          <p class="warning">QR unavailable. Use the link or file.</p>
        {/if}
      {:else}
        <p class="warning">The full URL would be {address.length} characters. The limit is {LIMITS.url}. Edit the plan to shorten it or share the complete file.</p>
      {/if}
      <div><Button icon="download" onClick={exportPlan}>Download challenge file</Button></div>
      <p class="muted">Open the JSON file in Practice → Challenges. A full backup contains private data and should never be shared.</p>
      {#if message}<p role="status" class="success">{message}</p>{/if}
    </div>
    {#if address.url && address.length <= LIMITS.qr && !failed}
      <figure>
        <canvas use:render={address.url} aria-label="QR code for the challenge link">Use the challenge link above.</canvas>
        <figcaption>Scan to preview · Generated on this device</figcaption>
      </figure>
    {/if}
  </div>
  <details><summary>QR software licence</summary><p style="white-space: pre-line">{licence}</p></details>
</section>
