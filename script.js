// 在这里为菜品添加图片：把 image: "" 改为例如 image: "images/红烧肉.jpg"。
const defaultDishes = [
  { id: "tomato-eggs", name: "番茄炒蛋", description: "酸甜开胃，简单又下饭。", ingredients: ["番茄", "鸡蛋", "小葱", "白糖"], image: "" },
  { id: "pork-ribs", name: "红烧排骨", description: "酱香浓郁，肉质软烂。", ingredients: ["排骨", "生姜", "八角", "冰糖", "生抽"], image: "" },
  { id: "fish", name: "清蒸鲈鱼", description: "鲜嫩清爽，保留食材本味。", ingredients: ["鲈鱼", "生姜", "小葱", "蒸鱼豉油"], image: "" },
  { id: "greens", name: "蒜蓉青菜", description: "清脆爽口，十分钟快手菜。", ingredients: ["青菜", "大蒜", "食用油", "食盐"], image: "" },
  { id: "chicken", name: "可乐鸡翅", description: "甜咸适中，小朋友也爱吃。", ingredients: ["鸡翅", "可乐", "生姜", "生抽", "芝麻"], image: "" },
  { id: "tofu", name: "麻婆豆腐", description: "麻辣鲜香，配米饭正好。", ingredients: ["嫩豆腐", "肉末", "豆瓣酱", "花椒", "小葱"], image: "" }
];

const STORAGE_KEY = "family-menu-dishes-v1";
const SUPABASE_URL = "https://wiahflfxlqxlvpiehalc.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_qV_-IsGrxD_T6BkZAl5XLw_1ph7pq97";
const supabaseClient = window.supabase?.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
let dishes = [];
let realtimeChannel = null;

const order = [];
let activeDish = null;

const dishGrid = document.querySelector("#dish-grid");
const cartPanel = document.querySelector("#cart-panel");
const backdrop = document.querySelector("#backdrop");
const cartItems = document.querySelector("#cart-items");
const countElements = [document.querySelector("#cart-count"), document.querySelector("#footer-count")];
const confirmButton = document.querySelector("#confirm-order");
const dialog = document.querySelector("#ingredient-dialog");
const form = document.querySelector("#ingredient-form");
const editDialog = document.querySelector("#edit-ingredients-dialog");
const editForm = document.querySelector("#edit-ingredients-form");
const ingredientEditor = document.querySelector("#ingredient-editor");
const newDishDialog = document.querySelector("#new-dish-dialog");
const newDishForm = document.querySelector("#new-dish-form");
const newDishImage = document.querySelector("#new-dish-image");
const newImagePreview = document.querySelector("#new-image-preview");
const toast = document.querySelector("#toast");

function loadDishes() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!Array.isArray(saved)) return structuredClone(defaultDishes);
    const cleanDishes = saved.filter((dish) => dish && typeof dish.id === "string" && typeof dish.name === "string" && Array.isArray(dish.ingredients))
      .map((dish) => ({ id: dish.id, name: dish.name, description: typeof dish.description === "string" ? dish.description : "", ingredients: dish.ingredients.filter((item) => typeof item === "string"), image: typeof dish.image === "string" ? dish.image : "" }));
    return cleanDishes.length ? cleanDishes : structuredClone(defaultDishes);
  } catch {
    return structuredClone(defaultDishes);
  }
}

function saveDishes() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(dishes));
    return true;
  } catch {
    showToast("保存空间不足，请换一张更小的图片后重试。");
    return false;
  }
}

function rowToDish(row) {
  return {
    id: row.id,
    name: row.name,
    description: row.description || "",
    ingredients: Array.isArray(row.ingredients) ? row.ingredients.filter((item) => typeof item === "string") : [],
    image: row.image_url || ""
  };
}

function dishToRow(dish) {
  return {
    id: dish.id,
    name: dish.name,
    description: dish.description || "",
    ingredients: dish.ingredients || [],
    image_url: dish.image || null,
    updated_at: new Date().toISOString()
  };
}

async function loadFromCloud() {
  if (!supabaseClient) throw new Error("Supabase 未加载");
  const { data, error } = await supabaseClient.from("dishes").select("*").order("created_at", { ascending: true });
  if (error) throw error;
  return (data || []).map(rowToDish);
}

function applyRemoteChange(payload) {
  if (payload.eventType === "DELETE") {
    dishes = dishes.filter((dish) => dish.id !== payload.old.id);
  } else {
    const incoming = rowToDish(payload.new);
    const index = dishes.findIndex((dish) => dish.id === incoming.id);
    if (index === -1) dishes.push(incoming);
    else dishes[index] = incoming;
  }
  saveDishes();
  renderDishes();
}

function subscribeToCloud() {
  if (!supabaseClient) return;
  realtimeChannel = supabaseClient.channel("dishes-realtime")
    .on("postgres_changes", { event: "*", schema: "public", table: "dishes" }, applyRemoteChange)
    .subscribe((status) => {
      if (status === "SUBSCRIBED") showToast("已连接云端，修改会实时同步。");
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") showToast("云端实时连接暂时中断，将自动重试。");
    });
}

async function initializeDishes() {
  try {
    dishes = await loadFromCloud();
    if (!dishes.length) dishes = structuredClone(defaultDishes);
    saveDishes();
    renderDishes();
    subscribeToCloud();
  } catch (error) {
    console.error("加载云端菜品失败", error);
    dishes = loadDishes();
    renderDishes();
    showToast("暂时无法连接云端，当前使用本地缓存。");
  }
}

async function insertDish(dish) {
  if (!supabaseClient) throw new Error("Supabase 未加载");
  const { error } = await supabaseClient.from("dishes").insert(dishToRow(dish));
  if (error) throw error;
}

async function updateDish(dish, fields = {}) {
  if (!supabaseClient) throw new Error("Supabase 未加载");
  const { error } = await supabaseClient.from("dishes").update({ ...dishToRow(dish), ...fields }).eq("id", dish.id);
  if (error) throw error;
}

async function removeDish(dishId) {
  if (!supabaseClient) throw new Error("Supabase 未加载");
  const { error } = await supabaseClient.from("dishes").delete().eq("id", dishId);
  if (error) throw error;
}

async function uploadImageFile(dish, dataUrl) {
  if (!supabaseClient) throw new Error("Supabase 未加载");
  const blob = await (await fetch(dataUrl)).blob();
  const path = `${dish.id}/${Date.now()}.jpg`;
  const { error: uploadError } = await supabaseClient.storage.from("dish-images").upload(path, blob, { contentType: "image/jpeg", upsert: true });
  if (uploadError) throw uploadError;
  const { data } = supabaseClient.storage.from("dish-images").getPublicUrl(path);
  return data.publicUrl;
}

async function uploadDishImage(dish, dataUrl) {
  const publicUrl = await uploadImageFile(dish, dataUrl);
  await updateDish(dish, { image_url: publicUrl });
  return publicUrl;
}

function imageMarkup(dish) {
  return dish.image
    ? `<img src="${escapeHtml(dish.image)}" alt="${escapeHtml(dish.name)}" />`
    : `<span>菜品图片<br>待添加</span>`;
}

function renderDishes() {
  dishGrid.innerHTML = dishes.map((dish) => `
    <article class="dish-card">
      <div class="image-placeholder">${imageMarkup(dish)}</div>
      <div class="dish-card-content">
        <h3>${escapeHtml(dish.name)}</h3>
        <p>${escapeHtml(dish.description)}</p>
        <div class="card-actions">
          <button type="button" data-dish-id="${dish.id}">选择配料</button>
          <button class="edit-button" type="button" data-edit-dish-id="${dish.id}">编辑配料</button>
        </div>
        <div class="card-actions manage-actions">
          <label class="image-upload-button">${dish.image ? "更换图片" : "上传图片"}<input type="file" accept="image/*" capture="environment" data-image-dish-id="${dish.id}" /></label>
          <button class="delete-dish-button" type="button" data-delete-dish-id="${dish.id}">删除菜品</button>
        </div>
      </div>
    </article>`).join("");
}

function openDishDialog(dishId) {
  activeDish = dishes.find((dish) => dish.id === dishId);
  document.querySelector("#dialog-title").textContent = activeDish.name;
  const image = document.querySelector("#dialog-image");
  image.innerHTML = imageMarkup(activeDish);
  document.querySelector("#ingredient-options").innerHTML = activeDish.ingredients.map((ingredient) => `
    <label class="ingredient-option"><input type="checkbox" name="ingredient" value="${escapeHtml(ingredient)}" checked> ${escapeHtml(ingredient)}</label>`).join("");
  dialog.showModal();
}

function openEditDialog(dishId) {
  activeDish = dishes.find((dish) => dish.id === dishId);
  document.querySelector("#edit-dialog-title").textContent = `编辑「${activeDish.name}」配料`;
  ingredientEditor.value = activeDish.ingredients.join("，");
  editDialog.showModal();
}

function openNewDishDialog() {
  newDishForm.reset();
  newImagePreview.textContent = "未选择图片";
  newDishDialog.showModal();
}

function splitIngredients(value) {
  return [...new Set(value.split(/[，,\n]/).map((item) => item.trim()).filter(Boolean))];
}

function compressImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("图片读取失败"));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error("图片格式不支持"));
      image.onload = () => {
        const maxSide = 1000;
        const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.78));
      };
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function renderOrder() {
  const count = order.length;
  countElements.forEach((element) => element.textContent = count);
  confirmButton.disabled = count === 0;
  cartItems.innerHTML = count ? order.map((item, index) => `
    <article class="cart-item">
      <div class="cart-item-top"><h3>${item.name}</h3><button class="remove-button" data-order-index="${index}" type="button">移除</button></div>
      <p>配料：${item.ingredients.length ? item.ingredients.join("、") : "默认做法"}</p>
    </article>`).join("") : '<p class="empty-state">还没有点菜，去选几道喜欢的吧。</p>';
}

function setCart(open) {
  cartPanel.classList.toggle("is-open", open);
  cartPanel.setAttribute("aria-hidden", String(!open));
  backdrop.hidden = !open;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
}

function xmlEscape(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[character]);
}

function createXlsx() {
  const textCell = (cell, value) => `<c r="${cell}" t="inlineStr"><is><t>${xmlEscape(value)}</t></is></c>`;
  const rows = [["序号", "菜品", "配料"], ...order.map((item, index) => [index + 1, item.name, item.ingredients.join("、") || "默认做法"])]
    .map((values, rowIndex) => `<row r="${rowIndex + 1}">${values.map((value, columnIndex) => textCell(`${String.fromCharCode(65 + columnIndex)}${rowIndex + 1}`, value)).join("")}</row>`).join("");
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows}</sheetData></worksheet>`;
  return createZip([
    { name: "[Content_Types].xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>` },
    { name: "_rels/.rels", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: "xl/workbook.xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="家庭点菜" sheetId="1" r:id="rId1"/></sheets></workbook>` },
    { name: "xl/_rels/workbook.xml.rels", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>` },
    { name: "xl/worksheets/sheet1.xml", data: sheet }
  ]);
}

function littleEndian(value, bytes) {
  const output = new Uint8Array(bytes);
  for (let index = 0; index < bytes; index += 1) output[index] = (value >>> (8 * index)) & 255;
  return output;
}

function joinBytes(parts) {
  const output = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
  let offset = 0;
  parts.forEach((part) => { output.set(part, offset); offset += part.length; });
  return output;
}

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function createZip(files) {
  const encoder = new TextEncoder();
  const now = new Date();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2);
  const dosDate = ((Math.max(now.getFullYear(), 1980) - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const localFiles = [];
  const centralFiles = [];
  let offset = 0;
  files.forEach((file) => {
    const name = encoder.encode(file.name);
    const data = encoder.encode(file.data);
    const crc = crc32(data);
    const local = joinBytes([littleEndian(0x04034b50, 4), littleEndian(20, 2), littleEndian(0, 2), littleEndian(0, 2), littleEndian(dosTime, 2), littleEndian(dosDate, 2), littleEndian(crc, 4), littleEndian(data.length, 4), littleEndian(data.length, 4), littleEndian(name.length, 2), littleEndian(0, 2), name, data]);
    const central = joinBytes([littleEndian(0x02014b50, 4), littleEndian(20, 2), littleEndian(20, 2), littleEndian(0, 2), littleEndian(0, 2), littleEndian(dosTime, 2), littleEndian(dosDate, 2), littleEndian(crc, 4), littleEndian(data.length, 4), littleEndian(data.length, 4), littleEndian(name.length, 2), littleEndian(0, 2), littleEndian(0, 2), littleEndian(0, 2), littleEndian(0, 2), littleEndian(0, 4), littleEndian(offset, 4), name]);
    localFiles.push(local);
    centralFiles.push(central);
    offset += local.length;
  });
  const centralSize = centralFiles.reduce((length, file) => length + file.length, 0);
  const end = joinBytes([littleEndian(0x06054b50, 4), littleEndian(0, 2), littleEndian(0, 2), littleEndian(files.length, 2), littleEndian(files.length, 2), littleEndian(centralSize, 4), littleEndian(offset, 4), littleEndian(0, 2)]);
  return joinBytes([...localFiles, ...centralFiles, end]);
}

function downloadExcel() {
  const blob = new Blob([createXlsx()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const date = new Date().toLocaleDateString("zh-CN").replaceAll("/", "-");
  link.href = url;
  link.download = `家庭点菜单-${date}.xlsx`;
  link.click();
  URL.revokeObjectURL(url);
  showToast("Excel（.xlsx）已下载到本地。");
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  window.setTimeout(() => toast.classList.remove("show"), 2600);
}

dishGrid.addEventListener("click", (event) => {
  const button = event.target.closest("[data-dish-id]");
  const editButton = event.target.closest("[data-edit-dish-id]");
  const deleteButton = event.target.closest("[data-delete-dish-id]");
  if (button) openDishDialog(button.dataset.dishId);
  if (editButton) openEditDialog(editButton.dataset.editDishId);
  if (deleteButton) deleteDish(deleteButton.dataset.deleteDishId);
});

dishGrid.addEventListener("change", async (event) => {
  const input = event.target.closest("[data-image-dish-id]");
  const [file] = input?.files || [];
  if (!input || !file) return;
  const dish = dishes.find((item) => item.id === input.dataset.imageDishId);
  if (!dish) return;
  try {
    const previousImage = dish.image;
    const compressed = await compressImage(file);
    dish.image = await uploadDishImage(dish, compressed);
    saveDishes();
    renderDishes();
    showToast(`${dish.name} 的图片已更新。`);
  } catch {
    showToast("图片处理失败，请换一张图片后重试。");
  }
});

async function deleteDish(dishId) {
  const index = dishes.findIndex((dish) => dish.id === dishId);
  if (index < 0) return;
  const dish = dishes[index];
  if (!window.confirm(`确定删除「${dish.name}」吗？此操作无法撤销。`)) return;
  try {
    await removeDish(dishId);
    dishes = dishes.filter((item) => item.id !== dishId);
    saveDishes();
    renderDishes();
    showToast(`${dish.name} 已删除并同步云端。`);
  } catch {
    showToast("删除失败，请检查网络后重试。");
  }
}

editForm.addEventListener("submit", async (event) => {
  if (event.submitter.value === "cancel") return;
  event.preventDefault();
  const previousIngredients = activeDish.ingredients;
  const nextIngredients = splitIngredients(ingredientEditor.value);
  try {
    await updateDish(activeDish, { ingredients: nextIngredients });
    activeDish.ingredients = nextIngredients;
    saveDishes();
    renderDishes();
    editDialog.close();
    showToast(`${activeDish.name} 的配料已保存并同步云端。`);
  } catch {
    activeDish.ingredients = previousIngredients;
    showToast("保存失败，请检查网络后重试。");
  }
});

newDishImage.addEventListener("change", async () => {
  const [file] = newDishImage.files;
  if (!file) {
    newImagePreview.textContent = "未选择图片";
    return;
  }
  try {
    const image = await compressImage(file);
    newImagePreview.innerHTML = `<img src="${image}" alt="新菜品图片预览" />`;
  } catch {
    newImagePreview.textContent = "图片无法预览，请重新选择。";
  }
});

newDishForm.addEventListener("submit", async (event) => {
  if (event.submitter.value === "cancel") return;
  event.preventDefault();
  const name = document.querySelector("#new-dish-name").value.trim();
  const ingredients = splitIngredients(document.querySelector("#new-dish-ingredients").value);
  if (!name || !ingredients.length) return;
  try {
    const [file] = newDishImage.files;
    const image = file ? await compressImage(file) : "";
    const dish = { id: globalThis.crypto?.randomUUID?.() || `dish-${Date.now()}`, name, description: document.querySelector("#new-dish-description").value.trim(), ingredients, image: "" };
    if (file) dish.image = await uploadImageFile(dish, image);
    await insertDish(dish);
    const existingIndex = dishes.findIndex((item) => item.id === dish.id);
    if (existingIndex === -1) dishes.push(dish);
    else dishes[existingIndex] = dish;
    saveDishes();
    renderDishes();
    newDishDialog.close();
    showToast(`${name} 已添加并同步云端。`);
  } catch {
    showToast("保存失败，请检查网络或图片后重试。");
  }
});

form.addEventListener("submit", (event) => {
  if (event.submitter.value === "cancel") return;
  event.preventDefault();
  const ingredients = [...new FormData(form).getAll("ingredient")];
  order.push({ name: activeDish.name, ingredients });
  renderOrder();
  dialog.close();
  setCart(true);
  showToast(`${activeDish.name} 已加入菜单。`);
});

cartItems.addEventListener("click", (event) => {
  const button = event.target.closest("[data-order-index]");
  if (!button) return;
  order.splice(Number(button.dataset.orderIndex), 1);
  renderOrder();
});

document.querySelector("#open-cart").addEventListener("click", () => setCart(true));
document.querySelector("#open-new-dish").addEventListener("click", openNewDishDialog);
document.querySelector("#close-cart").addEventListener("click", () => setCart(false));
backdrop.addEventListener("click", () => setCart(false));
confirmButton.addEventListener("click", downloadExcel);

renderOrder();
initializeDishes();

