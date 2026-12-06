

export const layoutEventMethods = {
  attachEventHandlers(container, stateManager) {
    const editor = this;
    const $container = $(container);

    $container.on("click", ".layout-tab", function() {
      const tab = $(this).data("tab");
      $container.find(".layout-tab").removeClass("border-b-2 border-indigo-600");
      $(this).addClass("border-b-2 border-indigo-600");

      const section = stateManager.getCurrentSection();
      let content = "";

      if (tab === "aisles") {
        content = editor.createAislesTab(section);
      } else if (tab === "numbering") {
        content = editor.createNumberingTab(section);
      } else if (tab === "per-row") {
        content = editor.createPerRowTab(section);
      }

      $container.find("#tab-content").html(content);
      stateManager.setActiveTab(tab);
    });

    $container.on("click", "#add-section-btn", function() {
      stateManager.addSection();
      const config = stateManager.getConfig();
      const currentIndex = stateManager.getCurrentSectionIndex();

      const $selectorContainer = $container.find("#section-selector").closest(".bg-white.border.rounded-lg");
      $selectorContainer.replaceWith(editor.createSectionSelector(config, currentIndex));

      const section = stateManager.getCurrentSection();
      const activeTab = stateManager.getActiveTab();
      let content = "";
      if (activeTab === "aisles") {
        content = editor.createAislesTab(section);
      } else if (activeTab === "numbering") {
        content = editor.createNumberingTab(section);
      } else if (activeTab === "per-row") {
        content = editor.createPerRowTab(section);
      }
      $container.find("#tab-content").html(content);

      stateManager.updatePreview();
    });

    $container.on("click", "#remove-section-btn", function() {
      stateManager.removeSection();
      const config = stateManager.getConfig();
      const currentIndex = stateManager.getCurrentSectionIndex();

      const $selectorContainer = $container.find("#section-selector").closest(".bg-white.border.rounded-lg");
      $selectorContainer.replaceWith(editor.createSectionSelector(config, currentIndex));

      const section = stateManager.getCurrentSection();
      if (section) {
        const activeTab = stateManager.getActiveTab();
        let content = "";
        if (activeTab === "aisles") {
          content = editor.createAislesTab(section);
        } else if (activeTab === "numbering") {
          content = editor.createNumberingTab(section);
        } else if (activeTab === "per-row") {
          content = editor.createPerRowTab(section);
        }
        $container.find("#tab-content").html(content);
      } else {
        $container.find("#tab-content").html(`
          <div class="bg-white border rounded-b-lg p-8 text-center text-gray-500">
            <i class="fas fa-inbox text-4xl mb-2"></i>
            <p>No sections available. Click "Add Section" to start.</p>
          </div>
        `);
      }

      stateManager.updatePreview();
    });

    $container.on("change", "#section-selector", function() {
      const newIndex = parseInt($(this).val(), 10);
      stateManager.setCurrentSectionIndex(newIndex);
      const section = stateManager.getCurrentSection();
      const config = stateManager.getConfig();

      $container.find("#section-selector").parent().parent().parent().html(
        editor.createSectionSelector(config, newIndex)
      );

      const activeTab = stateManager.getActiveTab();

      let content = "";
      if (activeTab === "aisles") {
        content = editor.createAislesTab(section);
      } else if (activeTab === "numbering") {
        content = editor.createNumberingTab(section);
      } else if (activeTab === "per-row") {
        content = editor.createPerRowTab(section);
      }

      $container.find("#tab-content").html(content);
      stateManager.updatePreview();
    });

    $container.on("change", "#section-name", function() {
      const section = stateManager.getCurrentSection();
      if (section) {
        section.name = $(this).val().trim();
        const config = stateManager.getConfig();
        const currentIndex = stateManager.getCurrentSectionIndex();
        $container.find("#section-selector").html(
          config.sections.map((s, idx) =>
            `<option value="${idx}" ${idx === currentIndex ? "selected" : ""}>${s.name}</option>`
          ).join("")
        );
        stateManager.updatePreview();
      }
    });

    $container.on("change", "#section-rows", function() {
      const section = stateManager.getCurrentSection();
      if (section) {
        section.rows = parseInt($(this).val(), 10) || 1;
        stateManager.updatePreview();
      }
    });

    $container.on("change", "#section-seats-per-row", function() {
      const section = stateManager.getCurrentSection();
      if (section) {
        section.seatsPerRow = parseInt($(this).val(), 10) || 1;
        stateManager.updatePreview();
      }
    });

    $container.on("change", "#section-tier", function() {
      const section = stateManager.getCurrentSection();
      if (section) {
        section.tier = $(this).val();
        stateManager.updatePreview();
      }
    });

    $container.on("change", "#section-start-row", function() {
      const section = stateManager.getCurrentSection();
      if (section) {
        section.startRow = $(this).val().trim().toUpperCase();
        stateManager.updatePreview();
      }
    });

    $container.on("click", "#add-aisle-btn", function() {
      const section = stateManager.getCurrentSection();
      if (!section.aisles) {
        section.aisles = [];
      }
      section.aisles.push({
        type: "vertical",
        mode: "afterSeat",
        position: 0,
        width: 1.0,
        label: ""
      });
      $container.find("#tab-content").html(editor.createAislesTab(section));
      stateManager.updatePreview();
    });

    $container.on("click", ".remove-aisle-btn", function() {
      const index = $(this).closest("[data-aisle-index]").data("aisle-index");
      const section = stateManager.getCurrentSection();
      section.aisles.splice(index, 1);
      $container.find("#tab-content").html(editor.createAislesTab(section));
      stateManager.updatePreview();
    });

    $container.on("change", ".aisle-type", function() {
      const $aisleItem = $(this).closest("[data-aisle-index]");
      const index = $aisleItem.data("aisle-index");
      const section = stateManager.getCurrentSection();
      if (section && section.aisles && section.aisles[index]) {
        section.aisles[index].type = $(this).val();
        stateManager.refreshAislesTab();
        stateManager.updatePreview();
      }
    });

    $container.on("change", ".aisle-position", function() {
      const $aisleItem = $(this).closest("[data-aisle-index]");
      const index = $aisleItem.data("aisle-index");
      const section = stateManager.getCurrentSection();
      if (section && section.aisles && section.aisles[index]) {
        const position = parseInt($(this).val(), 10);
        const maxPosition = section.aisles[index].type === "vertical"
          ? section.seatsPerRow
          : section.rows;

        if (!isNaN(position) && position >= 0 && position < maxPosition) {
          section.aisles[index].position = position;
          $(this).removeClass("border-red-500");
          $aisleItem.removeClass("border-red-300 bg-red-50");
        } else {
          $(this).addClass("border-red-500");
          $aisleItem.addClass("border-red-300 bg-red-50");
        }
        stateManager.updatePreview();
      }
    });

    $container.on("change", ".aisle-width", function() {
      const $aisleItem = $(this).closest("[data-aisle-index]");
      const index = $aisleItem.data("aisle-index");
      const section = stateManager.getCurrentSection();
      if (section && section.aisles && section.aisles[index]) {
        const width = parseFloat($(this).val());
        if (!isNaN(width) && width >= 0.5 && width <= 10) {
          section.aisles[index].width = width;
        }
        stateManager.updatePreview();
      }
    });

    $container.on("change", ".aisle-label", function() {
      const $aisleItem = $(this).closest("[data-aisle-index]");
      const index = $aisleItem.data("aisle-index");
      const section = stateManager.getCurrentSection();
      if (section && section.aisles && section.aisles[index]) {
        section.aisles[index].label = $(this).val().trim();
        stateManager.updatePreview();
      }
    });

    $container.on("change", "#global-direction", function() {
      const section = stateManager.getCurrentSection();
      if (section) {
        if (!section.seatNumbering) {
          section.seatNumbering = {
            globalDirection: "L_TO_R",
            startNumber: 1,
            prefix: "",
            suffix: "",
            skipNumbers: [],
            skipSeatIndices: []
          };
        }
        section.seatNumbering.globalDirection = $(this).val();
        $container.find("#numbering-preview").html(editor.generateNumberingPreview(section));
        stateManager.updatePreview();
      }
    });

    $container.on("change", "#start-number", function() {
      const section = stateManager.getCurrentSection();
      if (section) {
        if (!section.seatNumbering) {
          section.seatNumbering = {
            globalDirection: "L_TO_R",
            startNumber: 1,
            prefix: "",
            suffix: "",
            skipNumbers: [],
            skipSeatIndices: []
          };
        }
        const value = parseInt($(this).val(), 10);
        if (!isNaN(value) && value > 0) {
          section.seatNumbering.startNumber = value;
        }
        $container.find("#numbering-preview").html(editor.generateNumberingPreview(section));
        stateManager.updatePreview();
      }
    });

    $container.on("change", "#seat-prefix", function() {
      const section = stateManager.getCurrentSection();
      if (section) {
        if (!section.seatNumbering) {
          section.seatNumbering = {
            globalDirection: "L_TO_R",
            startNumber: 1,
            prefix: "",
            suffix: "",
            skipNumbers: [],
            skipSeatIndices: []
          };
        }
        section.seatNumbering.prefix = $(this).val().trim();
        $container.find("#numbering-preview").html(editor.generateNumberingPreview(section));
        stateManager.updatePreview();
      }
    });

    $container.on("change", "#seat-suffix", function() {
      const section = stateManager.getCurrentSection();
      if (section) {
        if (!section.seatNumbering) {
          section.seatNumbering = {
            globalDirection: "L_TO_R",
            startNumber: 1,
            prefix: "",
            suffix: "",
            skipNumbers: [],
            skipSeatIndices: []
          };
        }
        section.seatNumbering.suffix = $(this).val().trim();
        $container.find("#numbering-preview").html(editor.generateNumberingPreview(section));
        stateManager.updatePreview();
      }
    });

    $container.on("click", "#add-skip-number-btn", function() {
      const value = parseInt($container.find("#skip-number-input").val(), 10);
      if (!isNaN(value) && value > 0) {
        const section = stateManager.getCurrentSection();
        if (section) {
          if (!section.seatNumbering) {
            section.seatNumbering = {
              globalDirection: "L_TO_R",
              startNumber: 1,
              prefix: "",
              suffix: "",
              skipNumbers: [],
              skipSeatIndices: []
            };
          }
          if (!section.seatNumbering.skipNumbers) {
            section.seatNumbering.skipNumbers = [];
          }
          if (!section.seatNumbering.skipNumbers.includes(value)) {
            section.seatNumbering.skipNumbers.push(value);
            $container.find("#skip-number-input").val("");
            $container.find("#tab-content").html(editor.createNumberingTab(section));
            stateManager.updatePreview();
          }
        }
      }
    });

    $container.on("click", "#add-skip-index-btn", function() {
      const value = parseInt($container.find("#skip-index-input").val(), 10);
      const section = stateManager.getCurrentSection();
      if (section && !isNaN(value) && value >= 0 && value < section.seatsPerRow) {
        if (!section.seatNumbering) {
          section.seatNumbering = {
            globalDirection: "L_TO_R",
            startNumber: 1,
            prefix: "",
            suffix: "",
            skipNumbers: [],
            skipSeatIndices: []
          };
        }
        if (!section.seatNumbering.skipSeatIndices) {
          section.seatNumbering.skipSeatIndices = [];
        }
        if (!section.seatNumbering.skipSeatIndices.includes(value)) {
          section.seatNumbering.skipSeatIndices.push(value);
          $container.find("#skip-index-input").val("");
          $container.find("#tab-content").html(editor.createNumberingTab(section));
          stateManager.updatePreview();
        }
      }
    });

    $container.on("click", "#refresh-preview-btn", function() {
      stateManager.updatePreview();
    });

    $container.on("click", "#zoom-in-btn", function() {
      stateManager.zoomIn();
    });

    $container.on("click", "#zoom-out-btn", function() {
      stateManager.zoomOut();
    });
  },

};
