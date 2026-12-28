/* EPLER AI Media Studio — campaign planning MVP.
 * This creates editable planning data locally. It does not render a video or call a generation provider.
 */
(() => {
  "use strict";
  const form = document.getElementById("campaign-form");
  const board = document.getElementById("storyboard");
  const jsonButton = document.getElementById("export-json");
  const briefButton = document.getElementById("export-brief");
  const status = document.getElementById("export-status");
  const assetInput = document.getElementById("assets");
  const assetPreview = document.getElementById("asset-preview");
  const providerStatus = document.getElementById("provider-status");
  let assetUrls = [];
  let project = null;
  let latestCampaignPlan = null;
  let activeApprovalId = null;
  let reviewedModels = [];

  const styleNames = {
    cinematic: "Cinematic product commercial",
    japan: "Japan-inspired urban billboard",
    dubai: "Dubai-inspired luxury billboard",
    anamorphic: "3D anamorphic-style screen illusion",
    ugc: "Creator / UGC-inspired concept",
    studio: "Minimal studio showcase",
    unboxing: "Unboxing / product reveal",
    tutorial: "Product tutorial"
  };
  const formatNames = {
    vertical: "Vertical 9:16",
    square: "Square 1:1",
    landscape: "Landscape 16:9",
    billboard: "Custom digital billboard — obtain exact screen specs",
    campaign: "Multi-format campaign pack"
  };

  async function loadProviderStatus() {
    try {
      const response = await fetch("/api/media/capabilities", { headers: { "accept": "application/json" } });
      if (!response.ok) throw new Error("status unavailable");
      const data = await response.json();
      providerStatus.textContent = [
        data.canGenerateImages ? "Free-plan AI image tools are enabled (" + data.dailyImageLimit + " total operations per UTC day, shared by generation and editing)." : "AI image tools are gated until free-plan confirmation, feature enablement, and quota migration.",
        data.canCreateLocalVideo ? "Local slideshow video creation is available in this browser." : "",
        data.canEnhanceLocalMedia ? "Basic local photo/video correction is available." : "",
        "External AI video generation and advanced AI restoration are not enabled."
      ].filter(Boolean).join(" ");
    } catch {
      providerStatus.textContent = "Media provider status could not be checked. Campaign planning and local exports remain available.";
    }
  }

  function clearAssetPreviews() {
    for (const url of assetUrls) URL.revokeObjectURL(url);
    assetUrls = [];
    assetPreview.replaceChildren();
  }

  assetInput.addEventListener("change", () => {
    clearAssetPreviews();
    const files = Array.from(assetInput.files || []).slice(0, 12);
    for (const file of files) {
      const url = URL.createObjectURL(file);
      assetUrls.push(url);
      const card = document.createElement("div");
      card.className = "scene";
      const name = document.createElement("strong");
      name.textContent = file.name;
      const detail = document.createElement("p");
      detail.textContent = (file.type || "Unknown file type") + " · " + Math.max(1, Math.round(file.size / 1024)) + " KB";
      card.append(name, detail);
      if (file.type.startsWith("image/")) {
        const preview = document.createElement("img");
        preview.src = url; preview.alt = "Local preview of " + file.name;
        preview.style.cssText = "display:block;width:100%;max-height:180px;object-fit:contain;border-radius:8px;margin-top:8px";
        card.append(preview);
      } else if (file.type.startsWith("video/")) {
        const preview = document.createElement("video");
        preview.src = url; preview.controls = true; preview.preload = "metadata";
        preview.style.cssText = "display:block;width:100%;max-height:180px;border-radius:8px;margin-top:8px";
        card.append(preview);
      }
      assetPreview.append(card);
    }
    if ((assetInput.files || []).length > 12) {
      status.textContent = "Showing the first 12 selected files. Choose fewer files for this planning preview.";
    }
  });

  function value(name) {
    return String(new FormData(form).get(name) || "").trim();
  }

  function buildScenes(data) {
    const duration = Number(data.durationSeconds);
    const count = duration === 15 ? 4 : duration === 30 ? 5 : 7;
    const facts = data.facts.split(/[\n.;]+/).map(s => s.trim()).filter(Boolean);
    const benefit = facts[0] || "Introduce the confirmed product benefit";
    const proof = facts[1] || "Show only a verified product detail or authentic demonstration";
    const opening = data.style === "japan"
      ? "Fast, high-energy city-screen opening; bold type and a clean product silhouette."
      : data.style === "dubai"
        ? "Premium architectural-scale reveal with refined lighting and spacious composition."
        : data.style === "anamorphic"
          ? "Forced-perspective concept preview from one specified viewer position; label as a screen illusion."
          : data.style === "ugc"
            ? "Creator-style framing and conversational pacing; use a real, authorized presenter for any testimonial."
            : "Establish a strong visual hook and introduce the product clearly.";
    const scenes = [
      {title:"Hook / attention",visual:opening,copy:"A short opening line that creates curiosity without an unsupported promise.",audio:"Music begins; optional opening sound cue."},
      {title:"Product reveal",visual:"Show the supplied product reference clearly. Preserve packaging, logo, shape, color, and labels.",copy:data.product,audio:"Narration introduces the product by its correct name."},
      {title:"Verified benefit",visual:"Use a close-up or visual metaphor that does not imply an unverified result.",copy:benefit,audio:"Explain this confirmed feature in plain language."},
      {title:"Proof / detail",visual:"Show authentic supplied footage, label detail, or a demonstrable feature.",copy:proof,audio:"Use only evidence supplied or approved by the campaign owner."},
      {title:"Brand close / CTA",visual:"End card with logo, product, and clear next step; maintain readable safe areas.",copy:data.offer || "Add an approved call to action.",audio:"Clear closing line; music resolves."}
    ];
    if (count > 5) scenes.splice(4,0,
      {title:"Lifestyle / use context",visual:"Show a realistic context for the product. Mark generated scenes as synthetic and avoid implying a real customer experience.",copy:"Connect the product to the intended audience.",audio:"Optional supporting narration."},
      {title:"Campaign reminder",visual:"Reinforce one confirmed differentiator with uncluttered graphics.",copy:benefit,audio:"Short recap before the close."}
    );
    if (count === 4) scenes.splice(3,1);
    const each = Math.floor(duration / scenes.length);
    return scenes.map((s,i)=>({...s,scene:i+1,seconds:i===scenes.length-1?duration-each*(scenes.length-1):each}));
  }

  function escapeHtml(text) {
    return String(text).replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
  }

  function render() {
    const data = {
      schemaVersion:1,
      projectType:"product-ad-campaign",
      createdAt:new Date().toISOString(),
      product:value("product"),
      facts:value("facts"),
      audience:value("audience"),
      objective:value("goal"),
      style:value("style"),
      styleLabel:styleNames[value("style")],
      format:value("format"),
      formatLabel:formatNames[value("format")],
      language:value("language"),
      durationSeconds:Number(value("duration")),
      marketplace:value("marketplace"),
      affiliateLink:value("affiliateLink"),
      offer:value("offer"),
      brandVoice:value("brandvoice"),
      assets:Array.from(assetInput.files || []).slice(0,12).map(file=>({name:file.name,type:file.type,sizeBytes:file.size,uploaded:false})),
      status:"draft-storyboard",
      providerStatus:"not-connected",
      affiliateDisclosure:"Affiliate link: I may earn a commission if you purchase through this link, at no extra cost to you.",
      affiliateCaption:"",
      hashtags:[],
      scenes:[]
    };
    if (data.affiliateLink) {
      try { const link = new URL(data.affiliateLink); if (link.protocol !== "https:") throw new Error("HTTPS required"); }
      catch { status.textContent = "Affiliate link must be a valid HTTPS URL. Check it or leave it blank."; return; }
    }
    const productTags = data.product.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).slice(0,3).map(word => "#" + word);
    const marketplaceTag = data.marketplace === "Shopee" ? "#ShopeeFinds" : data.marketplace === "TikTok Shop" ? "#TikTokShopFinds" : data.marketplace === "Lazada" ? "#LazadaFinds" : "#OnlineShopping";
    data.hashtags = [...new Set([...productTags, "#ProductFinds", marketplaceTag, "#BudolFinds", "#ShopNow"])];
    data.affiliateCaption = [data.product + " — discover the details and see if it fits what you need.", data.facts, data.offer || "", data.affiliateLink ? "Shop here: " + data.affiliateLink : "Add your confirmed product or affiliate link before publishing.", data.affiliateLink ? data.affiliateDisclosure : "", data.hashtags.join(" ")].filter(Boolean).join("\n\n");
    data.scenes = buildScenes(data);
    project = data;
    board.replaceChildren();
    const summary=document.createElement("div");
    summary.className="notice";
    summary.textContent = data.product+" · "+data.styleLabel+" · "+data.formatLabel+" · "+data.durationSeconds+" seconds";
    board.append(summary);
    for(const scene of data.scenes){
      const article=document.createElement("article");
      article.className="scene";
      const head=document.createElement("div");
      head.className="scene-head";
      const heading=document.createElement("span");
      heading.textContent="SCENE "+scene.scene+" · "+scene.seconds+"s";
      const tag=document.createElement("span");
      tag.className="tag"; tag.textContent="Editable draft";
      head.append(heading,tag);
      const title=document.createElement("strong"); title.textContent=scene.title;
      article.append(head,title);
      for(const [key,labelText] of [["visual","Visual direction"],["copy","On-screen copy"],["audio","Audio direction"]]){
        const label=document.createElement("label");
        label.textContent=labelText;
        label.htmlFor="scene-"+scene.scene+"-"+key;
        const field=document.createElement("textarea");
        field.id=label.htmlFor;
        field.value=scene[key];
        field.rows=key==="visual"?3:2;
        field.addEventListener("input",()=>{scene[key]=field.value;status.textContent="Storyboard edits are included in the next project export.";});
        article.append(label,field);
      }
      board.append(article);
    }
    jsonButton.disabled=false;
    briefButton.disabled=false;
    status.textContent="Storyboard ready. Export the project package or production brief.";
  }

  function download(filename, content, type) {
    const blob=new Blob([content],{type});
    const url=URL.createObjectURL(blob);
    const anchor=document.createElement("a");
    anchor.href=url; anchor.download=filename; anchor.rel="noopener";
    document.body.append(anchor); anchor.click(); anchor.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }

  function makeBrief(p) {
    const lines=[
      "# "+p.product+" — Advertisement Production Brief",
      "",
      "- Objective: "+p.objective,
      "- Audience: "+(p.audience||"To be defined"),
      "- Style: "+p.styleLabel,
      "- Format: "+p.formatLabel,
      "- Language: "+p.language,
      "- Duration: "+p.durationSeconds+" seconds",
      "- Brand voice: "+(p.brandVoice||"To be defined"),
      "",
      "## Confirmed product facts supplied by owner",
      p.facts,
      "",
      "## Offer / call to action",
      p.offer||"Not supplied — do not invent.",
      "",
      "## Suggested social caption and hashtags",
      p.affiliateCaption,
      "",
      "## Storyboard",
      ...p.scenes.flatMap(s=>[
        "### Scene "+s.scene+": "+s.title+" ("+s.seconds+"s)",
        "- Visual: "+s.visual,
        "- On-screen copy: "+s.copy,
        "- Audio: "+s.audio,
        ""
      ]),
      "## Production and approval checklist",
      "- Verify every product claim, price, offer, and disclaimer.",
      "- Use authorized logos, footage, music, fonts, and likenesses.",
      "- Confirm display/platform technical specifications before rendering.",
      "- Identify synthetic or materially altered scenes.",
      "- Review product fidelity, captions, audio, and safe areas.",
      "- Obtain owner approval before paid generation or publishing.",
      "",
      "Status: storyboard draft only. No video has been rendered or published."
    ];
    return lines.join("\n");
  }

  const planForm = document.getElementById("social-plan-form");
  const planResult = document.getElementById("social-plan-result");
  const planSubmit = document.getElementById("plan-submit");
  const approvalForm = document.getElementById("campaign-approval-form");
  const approvalAccounts = document.getElementById("approval-accounts");
  const approvalStatus = document.getElementById("approval-status");
  const approvalSummary = document.getElementById("approval-plan-summary");
  const approveButton = document.getElementById("approve-campaign");
  const revokeButton = document.getElementById("revoke-campaign");

  function refreshModelOptions() {
    const select = document.getElementById("approval-model");
    const provider = document.getElementById("approval-provider").value;
    select.replaceChildren();
    const options = reviewedModels.filter(model => model.provider === provider);
    for (const model of options) {
      const option = document.createElement("option"); option.value = model.modelId;
      option.textContent = model.modelId + (typeof model.estimateCostUsd === "number" ? " · estimated unit price $" + model.estimateCostUsd : " · price not listed");
      select.append(option);
    }
    if (!options.length) { const option=document.createElement("option"); option.value=""; option.textContent="No enabled models for this provider"; select.append(option); }
  }
  async function loadApprovalHistory() {
    try {
      const response = await fetch("/api/campaigns/approvals", {headers:{"accept":"application/json"}});
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Approval history unavailable.");
      const records = data.approvals || [];
      const active = records.find(item => item.status === "approved" && Date.parse(item.expires_at) > Date.now());
      if (active) { activeApprovalId = active.approval_id; revokeButton.disabled = false; }
      if (records.length) {
        const lines = records.slice(0,8).map(item => item.campaign_id + " · " + item.status + " · estimate $" + item.estimated_cost_usd + " / cap $" + item.max_spend_usd + " · expires " + item.expires_at);
        approvalStatus.textContent = (active ? "An active approval is available to revoke.\n" : "") + "SAVED APPROVAL HISTORY\n" + lines.join("\n");
      }
    } catch (error) {
      approvalStatus.textContent = error instanceof Error ? error.message : "Approval history could not be loaded.";
    }
  }
  async function loadApprovalCatalog() {
    try {
      const response = await fetch("/api/campaigns/approvals/catalog", {headers:{"accept":"application/json"}});
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Reviewed model catalog could not be loaded.");
      reviewedModels = data.models || [];
      document.getElementById("approval-catalog").value = data.revision || "";
      refreshModelOptions();
    } catch (error) { approvalStatus.textContent = error instanceof Error ? error.message : "Reviewed model catalog unavailable."; }
  }
  document.getElementById("approval-provider").addEventListener("change", refreshModelOptions);
  async function loadApprovalAccounts() {
    approvalAccounts.replaceChildren();
    approvalStatus.textContent = "Checking connected accounts…";
    try {
      const response = await fetch("/api/campaigns/approvals/accounts", {headers:{"accept":"application/json"}});
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Connected accounts could not be loaded.");
      const accounts = data.accounts || [];
      for (const account of accounts) {
        const option = document.createElement("option");
        option.value = account.connectionId;
        option.textContent = account.label + " · " + account.platform + " · " + account.status + " · scopes: " + (account.scopes || []).join(", ");
        option.disabled = account.status !== "connected";
        approvalAccounts.append(option);
      }
      approvalStatus.textContent = accounts.length ? "Loaded " + accounts.length + " account connection(s). Select the exact active accounts for this campaign." : "No connected social accounts found. Connect and authorize accounts before approval.";
    } catch (error) {
      approvalStatus.textContent = error instanceof Error ? error.message : "Account lookup unavailable. Check private access and database setup.";
    }
  }
  document.getElementById("reload-accounts").addEventListener("click", () => { loadApprovalAccounts(); loadApprovalCatalog(); });
  approvalForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (!latestCampaignPlan) { approvalStatus.textContent = "Calculate the campaign plan above first."; return; }
    if (!approvalForm.reportValidity()) return;
    const connectionIds = Array.from(approvalAccounts.selectedOptions).map(option => option.value);
    if (!connectionIds.length) { approvalStatus.textContent = "Select at least one connected social account."; return; }
    const payload = {
      connectionIds,
      plan: {
        startDate: latestCampaignPlan.startDate,
        endDateInclusive: latestCampaignPlan.endDateInclusive,
        timeZone: latestCampaignPlan.timeZone,
        niche: latestCampaignPlan.niche,
        nicheWasAutoSelected: latestCampaignPlan.nicheWasAutoSelected,
        videosPerDay: latestCampaignPlan.videosPerDay,
        totalVideos: latestCampaignPlan.totalVideos,
        postingTimes: latestCampaignPlan.dailyPostingTimes,
        platforms: latestCampaignPlan.platforms,
        provider: document.getElementById("approval-provider").value,
        modelId: document.getElementById("approval-model").value.trim(),
        catalogRevision: document.getElementById("approval-catalog").value.trim(),
        estimatedCostUsd: Number(document.getElementById("approval-estimate").value),
        maxSpendUsd: Number(document.getElementById("approval-budget").value)
      }
    };
    approveButton.disabled = true;
    approvalStatus.textContent = "Validating account ownership, permissions, budget, and exact plan…";
    try {
      const response = await fetch("/api/campaigns/approvals", {method:"POST",headers:{"content-type":"application/json","accept":"application/json"},body:JSON.stringify(payload)});
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Campaign approval could not be saved.");
      activeApprovalId = data.approvalId;
      revokeButton.disabled = false;
      approvalStatus.textContent = "APPROVED · " + data.campaignId + "\nExpires: " + data.expiresAt + "\nSnapshot: " + data.planDigest + "\n" + data.note;
    } catch (error) {
      approvalStatus.textContent = error instanceof Error ? error.message : "Approval could not be saved.";
    } finally { approveButton.disabled = false; }
  });
  revokeButton.addEventListener("click", async () => {
    if (!activeApprovalId) return;
    revokeButton.disabled = true;
    try {
      const response = await fetch("/api/campaigns/approvals/" + encodeURIComponent(activeApprovalId) + "/revoke", {method:"POST",headers:{"accept":"application/json"}});
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Approval could not be revoked.");
      approvalStatus.textContent = "Approval revoked. Campaign generation and publishing remain disabled.";
      activeApprovalId = null;
    } catch (error) {
      approvalStatus.textContent = error instanceof Error ? error.message : "Revocation failed.";
      revokeButton.disabled = false;
    }
  });

  planForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!planForm.reportValidity()) return;
    const formData = new FormData(planForm);
    const platforms = formData.getAll("platforms").map(String);
    const payload = {
      durationValue: Number(formData.get("durationValue")),
      durationUnit: String(formData.get("durationUnit")),
      niche: String(formData.get("niche") || ""),
      startDate: String(formData.get("startDate") || ""),
      timeZone: String(formData.get("timeZone") || "Asia/Manila"),
      platforms
    };
    if (!platforms.length) {
      planResult.textContent = "Select at least one social platform.";
      return;
    }
    planSubmit.disabled = true;
    planResult.textContent = "Calculating your campaign dates and video count…";
    try {
      const response = await fetch("/api/campaigns/plan", {
        method: "POST",
        headers: { "content-type": "application/json", "accept": "application/json" },
        body: JSON.stringify(payload)
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Campaign plan could not be calculated.");
      latestCampaignPlan = result;
      approvalSummary.textContent = "Plan ready: " + result.totalVideos + " videos · " + result.startDate + " to " + result.endDateInclusive + " · " + result.timeZone + "\nPosting: " + result.dailyPostingTimes.join(", ") + "\nPlatforms: " + result.platforms.join(", ") + "\nRecalculate the plan to replace these exact details before approval.";
      const platformNames = result.platforms.map(name => name.charAt(0).toUpperCase() + name.slice(1)).join(", ");
      planResult.textContent = [
        "CAMPAIGN PLAN PREVIEW",
        "Niche: " + result.niche + (result.nicheWasAutoSelected ? " (automatically selected)" : ""),
        "Dates: " + result.startDate + " through " + result.endDateInclusive,
        "Duration: " + result.days + " calendar days",
        "Videos: " + result.videosPerDay + " per day × " + result.days + " days = " + result.totalVideos + " videos",
        "Suggested posting times: " + result.dailyPostingTimes.join(", ") + " (" + result.timeZone + ")",
        "Target platforms: " + platformNames,
        "",
        "Not connected or published: generation and publishing are still disabled. Account authorization, provider setup, schedule approval, and budget approval are required before execution."
      ].join("\n");
    } catch (error) {
      planResult.textContent = error instanceof Error ? error.message : "Campaign plan failed. Please try again.";
    } finally {
      planSubmit.disabled = false;
    }
  });

  loadProviderStatus();
  loadApprovalAccounts();
  loadApprovalCatalog();
  loadApprovalHistory();

  form.addEventListener("submit",event=>{
    event.preventDefault();
    if(!form.reportValidity()) return;
    render();
  });
  document.getElementById("reset").addEventListener("click",()=>{
    form.reset(); project=null; clearAssetPreviews(); board.innerHTML='<div class="empty">Your storyboard will appear here after you complete the campaign brief.</div>';
    jsonButton.disabled=true; briefButton.disabled=true; status.textContent="Brief cleared.";
  });
  jsonButton.addEventListener("click",()=>{
    if(!project)return;
    download("epler-ai-"+project.product.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")+".json",JSON.stringify(project,null,2),"application/json");
    status.textContent="Project JSON download requested.";
  });
  briefButton.addEventListener("click",()=>{
    if(!project)return;
    download("epler-ai-production-brief.md",makeBrief(project),"text/markdown;charset=utf-8");
    status.textContent="Production brief download requested.";
  });
})();