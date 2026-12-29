import $ from "jquery";
import { readPositivePrice } from "@utils/catalogPrice.js";

let $tooltip = null;
let currentSeat = null;
let currentBinding = null;
let currentElement = null;
let hideTimer = null;
let nextBindingId = 0;
const bindings = new WeakMap();

function clearHideTimer() {
  if (hideTimer !== null) {clearTimeout(hideTimer);}
  hideTimer = null;
}

function createTooltip() {
  if ($tooltip?.[0]?.isConnected) {return;}

  const html = `
    <div id="seatTooltip" class="fixed bg-gray-900/95 text-white px-3 py-2 rounded-lg shadow-xl text-xs pointer-events-none z-[10000] hidden transition-opacity duration-200 backdrop-blur-sm border border-gray-700">
      <div class="font-semibold text-sm mb-1 text-yellow-400" data-tooltip-title></div>
      <div class="flex items-center gap-1.5 my-0.5 text-gray-100">
        <i class="fas fa-map-marker-alt text-[10px] text-blue-400"></i>
        <span data-tooltip-zone></span>
      </div>
      <div class="flex items-center gap-1.5 my-0.5 text-gray-100">
        <i class="fas fa-circle text-[8px]" data-tooltip-status-icon></i>
        <span data-tooltip-status></span>
      </div>
      <div class="flex items-center gap-1.5 my-0.5 text-green-400 font-semibold">
        <i class="fas fa-tag text-[10px]"></i>
        <span data-tooltip-price></span>
      </div>
    </div>
  `;

  $tooltip = $(html).appendTo("body");
}

function getSeatData($seat) {
  const status = $seat.attr("data-status") || $seat.data("status");
  const isSelected = $seat.hasClass("selected") || status === "selected";
  const isOccupied =
    $seat.hasClass("occupied") ||
    status === "occupied" ||
    status === "reserved";

  const seatId = $seat.attr("data-seat-id") || $seat.data("seat-id") || "";
  const fullId = $seat.attr("data-full-id") || $seat.data("full-id") || "";
  const displayId = seatId || (fullId ? fullId.split("-").pop() : "");

  return {
    seatId: displayId,
    fullId: fullId,
    zone: $seat.attr("data-zone") || $seat.data("zone") || "Section",
    price: $seat.attr("data-price") ?? $seat.data("price") ?? "",
    status: status || "available",
    isOccupied,
    isSelected,
  };
}

function getStatusInfo(data) {
  if (data.isSelected) {
    return {
      label: "Selected",
      iconClass: "text-yellow-400",
    };
  }
  if (data.isOccupied) {
    return {
      label: "Occupied",
      iconClass: "text-red-400",
    };
  }
  return {
    label: "Available",
    iconClass: "text-green-400",
  };
}

function updateTooltipContent(data) {
  if (!$tooltip) {return;}

  const statusInfo = getStatusInfo(data);
  const priceValue = readPositivePrice(data.price);
  const formattedPrice = priceValue === null ? "Price TBA" : `HKD ${priceValue.toLocaleString()}`;

  $tooltip.find("[data-tooltip-title]").text(`Seat ${data.seatId}`);
  $tooltip.find("[data-tooltip-zone]").text(data.zone);
  $tooltip.find("[data-tooltip-status]").text(statusInfo.label);
  $tooltip
    .find("[data-tooltip-status-icon]")
    .attr("class", `fas fa-circle text-[8px] ${statusInfo.iconClass}`);
  $tooltip.find("[data-tooltip-price]").text(formattedPrice);
}

function positionTooltip(event) {
  if (!$tooltip) {return;}

  const offset = 15;
  const tooltipWidth = $tooltip.outerWidth();
  const tooltipHeight = $tooltip.outerHeight();
  const viewportWidth = $(window).width();
  const viewportHeight = $(window).height();

  let x = event.clientX + offset;
  let y = event.clientY + offset;

  if (x + tooltipWidth > viewportWidth) {
    x = event.clientX - tooltipWidth - offset;
  }
  if (y + tooltipHeight > viewportHeight) {
    y = event.clientY - tooltipHeight - offset;
  }

  $tooltip.css({
    left: `${x}px`,
    top: `${y}px`,
  });
}

function moveTooltip(event) {
  if (!currentElement) {return;}
  if (!currentElement.isConnected || !currentBinding.root.isConnected ||
      !currentBinding.root.contains(currentElement) || bindings.get(currentBinding.root) !== currentBinding) {
    hideTooltip(false);
    return;
  }
  positionTooltip(event);
}

function showTooltip(binding, $seat, event) {
  if (bindings.get(binding.root) !== binding || !binding.root.isConnected) {return;}
  clearHideTimer();
  createTooltip();
  currentBinding = binding;
  currentElement = $seat[0];

  const data = getSeatData($seat);
  updateTooltipContent(data);
  positionTooltip(event);

  $tooltip.removeClass("hidden opacity-0").addClass("opacity-100");
  currentSeat = data.seatId;
  $(document).off("mousemove.seatTooltipPosition", moveTooltip)
    .on("mousemove.seatTooltipPosition", moveTooltip);
}

function hideTooltip(animate = true) {
  clearHideTimer();
  $(document).off("mousemove.seatTooltipPosition", moveTooltip);
  currentSeat = null;
  currentElement = null;
  if (!animate || !$tooltip) {
    $tooltip?.removeClass("opacity-100").addClass("hidden opacity-0");
    currentBinding = null;
    return;
  }
  const $fadingTooltip = $tooltip;
  $fadingTooltip.removeClass("opacity-100").addClass("opacity-0");
  hideTimer = setTimeout(() => {
    hideTimer = null;
    if ($tooltip === $fadingTooltip && !currentElement) {
      $fadingTooltip.addClass("hidden");
      currentBinding = null;
    }
  }, 200);
}

export function initSeatTooltip() {
  createTooltip();
  return { $tooltip, currentSeat };
}

export function getSeatTooltip() {
  createTooltip();
  return { $tooltip, currentSeat };
}

export function destroySeatTooltip() {
  hideTooltip(false);
  if ($tooltip) {
    $tooltip.remove();
    $tooltip = null;
  }
}

export function attachSeatTooltipListeners(containerSelector = "svg") {
  const $container = $(containerSelector);

  if (!$container.length) {
    console.warn(`Seat tooltip: Container "${containerSelector}" not found`);
    return;
  }

  createTooltip();

  const cleanups = [];
  $container.each(function () {
    const root = this;
    bindings.get(root)?.cleanup();
    const $root = $(root);
    const namespace = `.seatTooltipBinding${++nextBindingId}`;
    const binding = { root, cleanup: null };
    binding.cleanup = () => {
      if (bindings.get(root) !== binding) {return;}
      bindings.delete(root);
      $root.off(namespace);
      if (currentBinding === binding) {hideTooltip(false);}
    };
    bindings.set(root, binding);
    cleanups.push(binding.cleanup);
    $root.on(`mouseenter${namespace}`, "g.interactive-seat", function (event) {
      showTooltip(binding, $(this), event);
    });
    $root.on(`mouseleave${namespace}`, "g.interactive-seat", function () {
      if (currentBinding === binding && currentElement === this) {hideTooltip();}
    });
  });

  return () => {
    for (const cleanup of cleanups) {cleanup();}
  };
}
