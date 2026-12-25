#!/usr/bin/env node
import { createRequire as __herdrCreateRequire } from "node:module";
const require = __herdrCreateRequire(import.meta.url);
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __commonJS = (cb, mod) => function __require() {
  try {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  } catch (e2) {
    throw mod = 0, e2;
  }
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target2) => (target2 = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target2, "default", { value: mod, enumerable: true }) : target2,
  mod
));

// node_modules/picocolors/picocolors.js
var require_picocolors = __commonJS({
  "node_modules/picocolors/picocolors.js"(exports, module) {
    var p2 = process || {};
    var argv = p2.argv || [];
    var env = p2.env || {};
    var isColorSupported = !(!!env.NO_COLOR || argv.includes("--no-color")) && (!!env.FORCE_COLOR || argv.includes("--color") || p2.platform === "win32" || (p2.stdout || {}).isTTY && env.TERM !== "dumb" || !!env.CI);
    var formatter = (open, close, replace = open) => (input) => {
      let string = "" + input, index = string.indexOf(close, open.length);
      return ~index ? open + replaceClose(string, close, replace, index) + close : open + string + close;
    };
    var replaceClose = (string, close, replace, index) => {
      let result = "", cursor = 0;
      do {
        result += string.substring(cursor, index) + replace;
        cursor = index + close.length;
        index = string.indexOf(close, cursor);
      } while (~index);
      return result + string.substring(cursor);
    };
    var createColors = (enabled = isColorSupported) => {
      let f = enabled ? formatter : () => String;
      return {
        isColorSupported: enabled,
        reset: f("\x1B[0m", "\x1B[0m"),
        bold: f("\x1B[1m", "\x1B[22m", "\x1B[22m\x1B[1m"),
        dim: f("\x1B[2m", "\x1B[22m", "\x1B[22m\x1B[2m"),
        italic: f("\x1B[3m", "\x1B[23m"),
        underline: f("\x1B[4m", "\x1B[24m"),
        inverse: f("\x1B[7m", "\x1B[27m"),
        hidden: f("\x1B[8m", "\x1B[28m"),
        strikethrough: f("\x1B[9m", "\x1B[29m"),
        black: f("\x1B[30m", "\x1B[39m"),
        red: f("\x1B[31m", "\x1B[39m"),
        green: f("\x1B[32m", "\x1B[39m"),
        yellow: f("\x1B[33m", "\x1B[39m"),
        blue: f("\x1B[34m", "\x1B[39m"),
        magenta: f("\x1B[35m", "\x1B[39m"),
        cyan: f("\x1B[36m", "\x1B[39m"),
        white: f("\x1B[37m", "\x1B[39m"),
        gray: f("\x1B[90m", "\x1B[39m"),
        bgBlack: f("\x1B[40m", "\x1B[49m"),
        bgRed: f("\x1B[41m", "\x1B[49m"),
        bgGreen: f("\x1B[42m", "\x1B[49m"),
        bgYellow: f("\x1B[43m", "\x1B[49m"),
        bgBlue: f("\x1B[44m", "\x1B[49m"),
        bgMagenta: f("\x1B[45m", "\x1B[49m"),
        bgCyan: f("\x1B[46m", "\x1B[49m"),
        bgWhite: f("\x1B[47m", "\x1B[49m"),
        blackBright: f("\x1B[90m", "\x1B[39m"),
        redBright: f("\x1B[91m", "\x1B[39m"),
        greenBright: f("\x1B[92m", "\x1B[39m"),
        yellowBright: f("\x1B[93m", "\x1B[39m"),
        blueBright: f("\x1B[94m", "\x1B[39m"),
        magentaBright: f("\x1B[95m", "\x1B[39m"),
        cyanBright: f("\x1B[96m", "\x1B[39m"),
        whiteBright: f("\x1B[97m", "\x1B[39m"),
        bgBlackBright: f("\x1B[100m", "\x1B[49m"),
        bgRedBright: f("\x1B[101m", "\x1B[49m"),
        bgGreenBright: f("\x1B[102m", "\x1B[49m"),
        bgYellowBright: f("\x1B[103m", "\x1B[49m"),
        bgBlueBright: f("\x1B[104m", "\x1B[49m"),
        bgMagentaBright: f("\x1B[105m", "\x1B[49m"),
        bgCyanBright: f("\x1B[106m", "\x1B[49m"),
        bgWhiteBright: f("\x1B[107m", "\x1B[49m")
      };
    };
    module.exports = createColors();
    module.exports.createColors = createColors;
  }
});

// node_modules/sisteransi/src/index.js
var require_src = __commonJS({
  "node_modules/sisteransi/src/index.js"(exports, module) {
    "use strict";
    var ESC = "\x1B";
    var CSI = `${ESC}[`;
    var beep = "\x07";
    var cursor = {
      to(x2, y3) {
        if (!y3) return `${CSI}${x2 + 1}G`;
        return `${CSI}${y3 + 1};${x2 + 1}H`;
      },
      move(x2, y3) {
        let ret = "";
        if (x2 < 0) ret += `${CSI}${-x2}D`;
        else if (x2 > 0) ret += `${CSI}${x2}C`;
        if (y3 < 0) ret += `${CSI}${-y3}A`;
        else if (y3 > 0) ret += `${CSI}${y3}B`;
        return ret;
      },
      up: (count = 1) => `${CSI}${count}A`,
      down: (count = 1) => `${CSI}${count}B`,
      forward: (count = 1) => `${CSI}${count}C`,
      backward: (count = 1) => `${CSI}${count}D`,
      nextLine: (count = 1) => `${CSI}E`.repeat(count),
      prevLine: (count = 1) => `${CSI}F`.repeat(count),
      left: `${CSI}G`,
      hide: `${CSI}?25l`,
      show: `${CSI}?25h`,
      save: `${ESC}7`,
      restore: `${ESC}8`
    };
    var scroll = {
      up: (count = 1) => `${CSI}S`.repeat(count),
      down: (count = 1) => `${CSI}T`.repeat(count)
    };
    var erase = {
      screen: `${CSI}2J`,
      up: (count = 1) => `${CSI}1J`.repeat(count),
      down: (count = 1) => `${CSI}J`.repeat(count),
      line: `${CSI}2K`,
      lineEnd: `${CSI}K`,
      lineStart: `${CSI}1K`,
      lines(count) {
        let clear = "";
        for (let i = 0; i < count; i++)
          clear += this.line + (i < count - 1 ? cursor.up() : "");
        if (count)
          clear += cursor.left;
        return clear;
      }
    };
    module.exports = { cursor, scroll, erase, beep };
  }
});

// src/cli.ts
import { readFileSync as readFileSync15 } from "node:fs";
import { join as join12 } from "node:path";

// node_modules/commander/lib/error.js
var CommanderError = class extends Error {
  /**
   * Constructs the CommanderError class
   * @param {number} exitCode suggested exit code which could be used with process.exit
   * @param {string} code an id string representing the error
   * @param {string} message human-readable description of the error
   */
  constructor(exitCode, code, message) {
    super(message);
    Error.captureStackTrace(this, this.constructor);
    this.name = this.constructor.name;
    this.code = code;
    this.exitCode = exitCode;
    this.nestedError = void 0;
  }
};
var InvalidArgumentError = class extends CommanderError {
  /**
   * Constructs the InvalidArgumentError class
   * @param {string} [message] explanation of why argument is invalid
   */
  constructor(message) {
    super(1, "commander.invalidArgument", message);
    Error.captureStackTrace(this, this.constructor);
    this.name = this.constructor.name;
  }
};

// node_modules/commander/lib/argument.js
var Argument = class {
  /**
   * Initialize a new command argument with the given name and description.
   * The default is that the argument is required, and you can explicitly
   * indicate this with <> around the name. Put [] around the name for an optional argument.
   *
   * @param {string} name
   * @param {string} [description]
   */
  constructor(name, description) {
    this.description = description || "";
    this.variadic = false;
    this.parseArg = void 0;
    this.defaultValue = void 0;
    this.defaultValueDescription = void 0;
    this.argChoices = void 0;
    switch (name[0]) {
      case "<":
        this.required = true;
        this._name = name.slice(1, -1);
        break;
      case "[":
        this.required = false;
        this._name = name.slice(1, -1);
        break;
      default:
        this.required = true;
        this._name = name;
        break;
    }
    if (this._name.endsWith("...")) {
      this.variadic = true;
      this._name = this._name.slice(0, -3);
    }
  }
  /**
   * Return argument name.
   *
   * @return {string}
   */
  name() {
    return this._name;
  }
  /**
   * @package
   */
  _collectValue(value, previous) {
    if (previous === this.defaultValue || !Array.isArray(previous)) {
      return [value];
    }
    previous.push(value);
    return previous;
  }
  /**
   * Set the default value, and optionally supply the description to be displayed in the help.
   *
   * @param {*} value
   * @param {string} [description]
   * @return {Argument}
   */
  default(value, description) {
    this.defaultValue = value;
    this.defaultValueDescription = description;
    return this;
  }
  /**
   * Set the custom handler for processing CLI command arguments into argument values.
   *
   * @param {Function} [fn]
   * @return {Argument}
   */
  argParser(fn) {
    this.parseArg = fn;
    return this;
  }
  /**
   * Only allow argument value to be one of choices.
   *
   * @param {string[]} values
   * @return {Argument}
   */
  choices(values) {
    this.argChoices = values.slice();
    this.parseArg = (arg, previous) => {
      if (!this.argChoices.includes(arg)) {
        throw new InvalidArgumentError(
          `Allowed choices are ${this.argChoices.join(", ")}.`
        );
      }
      if (this.variadic) {
        return this._collectValue(arg, previous);
      }
      return arg;
    };
    return this;
  }
  /**
   * Make argument required.
   *
   * @returns {Argument}
   */
  argRequired() {
    this.required = true;
    return this;
  }
  /**
   * Make argument optional.
   *
   * @returns {Argument}
   */
  argOptional() {
    this.required = false;
    return this;
  }
};
function humanReadableArgName(arg) {
  const nameOutput = arg.name() + (arg.variadic === true ? "..." : "");
  return arg.required ? "<" + nameOutput + ">" : "[" + nameOutput + "]";
}

// node_modules/commander/lib/command.js
import { EventEmitter } from "node:events";
import childProcess from "node:child_process";
import path from "node:path";
import fs from "node:fs";
import process2 from "node:process";
import { stripVTControlCharacters as stripVTControlCharacters2 } from "node:util";

// node_modules/commander/lib/help.js
import { stripVTControlCharacters } from "node:util";
var Help = class {
  constructor() {
    this.helpWidth = void 0;
    this.minWidthToWrap = 40;
    this.sortSubcommands = false;
    this.sortOptions = false;
    this.showGlobalOptions = false;
  }
  /**
   * prepareContext is called by Commander after applying overrides from `Command.configureHelp()`
   * and just before calling `formatHelp()`.
   *
   * Commander just uses the helpWidth and the rest is provided for optional use by more complex subclasses.
   *
   * @param {{ error?: boolean, helpWidth?: number, outputHasColors?: boolean }} contextOptions
   */
  prepareContext(contextOptions) {
    this.helpWidth = this.helpWidth ?? contextOptions.helpWidth ?? 80;
  }
  /**
   * Get an array of the visible subcommands. Includes a placeholder for the implicit help command, if there is one.
   *
   * @param {Command} cmd
   * @returns {Command[]}
   */
  visibleCommands(cmd) {
    const visibleCommands = cmd.commands.filter((cmd2) => !cmd2._hidden);
    const helpCommand = cmd._getHelpCommand();
    if (helpCommand && !helpCommand._hidden) {
      visibleCommands.push(helpCommand);
    }
    if (this.sortSubcommands) {
      visibleCommands.sort((a, b3) => {
        return a.name().localeCompare(b3.name());
      });
    }
    return visibleCommands;
  }
  /**
   * Compare options for sort.
   *
   * @param {Option} a
   * @param {Option} b
   * @returns {number}
   */
  compareOptions(a, b3) {
    const getSortKey = (option) => {
      return option.short ? option.short.replace(/^-/, "") : option.long.replace(/^--/, "");
    };
    return getSortKey(a).localeCompare(getSortKey(b3));
  }
  /**
   * Get an array of the visible options. Includes a placeholder for the implicit help option, if there is one.
   *
   * @param {Command} cmd
   * @returns {Option[]}
   */
  visibleOptions(cmd) {
    const visibleOptions = cmd.options.filter((option) => !option.hidden);
    const helpOption = cmd._getHelpOption();
    if (helpOption && !helpOption.hidden) {
      const removeShort = helpOption.short && cmd._findOption(helpOption.short);
      const removeLong = helpOption.long && cmd._findOption(helpOption.long);
      if (!removeShort && !removeLong) {
        visibleOptions.push(helpOption);
      } else if (helpOption.long && !removeLong) {
        visibleOptions.push(
          cmd.createOption(helpOption.long, helpOption.description).helpGroup(helpOption.helpGroupHeading)
        );
      } else if (helpOption.short && !removeShort) {
        visibleOptions.push(
          cmd.createOption(helpOption.short, helpOption.description).helpGroup(helpOption.helpGroupHeading)
        );
      }
    }
    if (this.sortOptions) {
      visibleOptions.sort(this.compareOptions);
    }
    return visibleOptions;
  }
  /**
   * Get an array of the visible global options. (Not including help.)
   *
   * @param {Command} cmd
   * @returns {Option[]}
   */
  visibleGlobalOptions(cmd) {
    if (!this.showGlobalOptions) return [];
    const globalOptions = [];
    for (let ancestorCmd = cmd.parent; ancestorCmd; ancestorCmd = ancestorCmd.parent) {
      const visibleOptions = ancestorCmd.options.filter(
        (option) => !option.hidden
      );
      globalOptions.push(...visibleOptions);
    }
    if (this.sortOptions) {
      globalOptions.sort(this.compareOptions);
    }
    return globalOptions;
  }
  /**
   * Get an array of the arguments if any have a description.
   *
   * @param {Command} cmd
   * @returns {Argument[]}
   */
  visibleArguments(cmd) {
    if (cmd._argsDescription) {
      cmd.registeredArguments.forEach((argument) => {
        argument.description = argument.description || cmd._argsDescription[argument.name()] || "";
      });
    }
    if (cmd.registeredArguments.find((argument) => argument.description)) {
      return cmd.registeredArguments;
    }
    return [];
  }
  /**
   * Get the command term to show in the list of subcommands.
   *
   * @param {Command} cmd
   * @returns {string}
   */
  subcommandTerm(cmd) {
    const args = cmd.registeredArguments.map((arg) => humanReadableArgName(arg)).join(" ");
    return cmd._name + (cmd._aliases[0] ? "|" + cmd._aliases[0] : "") + (cmd.options.length ? " [options]" : "") + // simplistic check for non-help option
    (args ? " " + args : "");
  }
  /**
   * Get the option term to show in the list of options.
   *
   * @param {Option} option
   * @returns {string}
   */
  optionTerm(option) {
    return option.flags;
  }
  /**
   * Get the argument term to show in the list of arguments.
   *
   * @param {Argument} argument
   * @returns {string}
   */
  argumentTerm(argument) {
    return argument.name();
  }
  /**
   * Get the longest command term length.
   *
   * @param {Command} cmd
   * @param {Help} helper
   * @returns {number}
   */
  longestSubcommandTermLength(cmd, helper) {
    return helper.visibleCommands(cmd).reduce((max, command) => {
      return Math.max(
        max,
        this.displayWidth(
          helper.styleSubcommandTerm(helper.subcommandTerm(command))
        )
      );
    }, 0);
  }
  /**
   * Get the longest option term length.
   *
   * @param {Command} cmd
   * @param {Help} helper
   * @returns {number}
   */
  longestOptionTermLength(cmd, helper) {
    return helper.visibleOptions(cmd).reduce((max, option) => {
      return Math.max(
        max,
        this.displayWidth(helper.styleOptionTerm(helper.optionTerm(option)))
      );
    }, 0);
  }
  /**
   * Get the longest global option term length.
   *
   * @param {Command} cmd
   * @param {Help} helper
   * @returns {number}
   */
  longestGlobalOptionTermLength(cmd, helper) {
    return helper.visibleGlobalOptions(cmd).reduce((max, option) => {
      return Math.max(
        max,
        this.displayWidth(helper.styleOptionTerm(helper.optionTerm(option)))
      );
    }, 0);
  }
  /**
   * Get the longest argument term length.
   *
   * @param {Command} cmd
   * @param {Help} helper
   * @returns {number}
   */
  longestArgumentTermLength(cmd, helper) {
    return helper.visibleArguments(cmd).reduce((max, argument) => {
      return Math.max(
        max,
        this.displayWidth(
          helper.styleArgumentTerm(helper.argumentTerm(argument))
        )
      );
    }, 0);
  }
  /**
   * Get the command usage to be displayed at the top of the built-in help.
   *
   * @param {Command} cmd
   * @returns {string}
   */
  commandUsage(cmd) {
    let cmdName = cmd._name;
    if (cmd._aliases[0]) {
      cmdName = cmdName + "|" + cmd._aliases[0];
    }
    let ancestorCmdNames = "";
    for (let ancestorCmd = cmd.parent; ancestorCmd; ancestorCmd = ancestorCmd.parent) {
      ancestorCmdNames = ancestorCmd.name() + " " + ancestorCmdNames;
    }
    return ancestorCmdNames + cmdName + " " + cmd.usage();
  }
  /**
   * Get the description for the command.
   *
   * @param {Command} cmd
   * @returns {string}
   */
  commandDescription(cmd) {
    return cmd.description();
  }
  /**
   * Get the subcommand summary to show in the list of subcommands.
   * (Fallback to description for backwards compatibility.)
   *
   * @param {Command} cmd
   * @returns {string}
   */
  subcommandDescription(cmd) {
    return cmd.summary() || cmd.description();
  }
  /**
   * Get the option description to show in the list of options.
   *
   * @param {Option} option
   * @return {string}
   */
  optionDescription(option) {
    const extraInfo = [];
    if (option.argChoices) {
      extraInfo.push(
        // use stringify to match the display of the default value
        `choices: ${option.argChoices.map((choice) => JSON.stringify(choice)).join(", ")}`
      );
    }
    if (option.defaultValue !== void 0) {
      const showDefault = option.required || option.optional || option.isBoolean() && typeof option.defaultValue === "boolean";
      if (showDefault) {
        extraInfo.push(
          `default: ${option.defaultValueDescription || JSON.stringify(option.defaultValue)}`
        );
      }
    }
    if (option.presetArg !== void 0 && option.optional) {
      extraInfo.push(`preset: ${JSON.stringify(option.presetArg)}`);
    }
    if (option.envVar !== void 0) {
      extraInfo.push(`env: ${option.envVar}`);
    }
    if (extraInfo.length > 0) {
      const extraDescription = `(${extraInfo.join(", ")})`;
      if (option.description) {
        return `${option.description} ${extraDescription}`;
      }
      return extraDescription;
    }
    return option.description;
  }
  /**
   * Get the argument description to show in the list of arguments.
   *
   * @param {Argument} argument
   * @return {string}
   */
  argumentDescription(argument) {
    const extraInfo = [];
    if (argument.argChoices) {
      extraInfo.push(
        // use stringify to match the display of the default value
        `choices: ${argument.argChoices.map((choice) => JSON.stringify(choice)).join(", ")}`
      );
    }
    if (argument.defaultValue !== void 0) {
      extraInfo.push(
        `default: ${argument.defaultValueDescription || JSON.stringify(argument.defaultValue)}`
      );
    }
    if (extraInfo.length > 0) {
      const extraDescription = `(${extraInfo.join(", ")})`;
      if (argument.description) {
        return `${argument.description} ${extraDescription}`;
      }
      return extraDescription;
    }
    return argument.description;
  }
  /**
   * Format a list of items, given a heading and an array of formatted items.
   *
   * @param {string} heading
   * @param {string[]} items
   * @param {Help} helper
   * @returns string[]
   */
  formatItemList(heading, items, helper) {
    if (items.length === 0) return [];
    return [helper.styleTitle(heading), ...items, ""];
  }
  /**
   * Group items by their help group heading.
   *
   * @param {Command[] | Option[]} unsortedItems
   * @param {Command[] | Option[]} visibleItems
   * @param {Function} getGroup
   * @returns {Map<string, Command[] | Option[]>}
   */
  groupItems(unsortedItems, visibleItems, getGroup) {
    const result = /* @__PURE__ */ new Map();
    unsortedItems.forEach((item) => {
      const group = getGroup(item);
      if (!result.has(group)) result.set(group, []);
    });
    visibleItems.forEach((item) => {
      const group = getGroup(item);
      if (!result.has(group)) {
        result.set(group, []);
      }
      result.get(group).push(item);
    });
    return result;
  }
  /**
   * Generate the built-in help text.
   *
   * @param {Command} cmd
   * @param {Help} helper
   * @returns {string}
   */
  formatHelp(cmd, helper) {
    const termWidth = helper.padWidth(cmd, helper);
    const helpWidth = helper.helpWidth ?? 80;
    function callFormatItem(term, description) {
      return helper.formatItem(term, termWidth, description, helper);
    }
    let output = [
      `${helper.styleTitle("Usage:")} ${helper.styleUsage(helper.commandUsage(cmd))}`,
      ""
    ];
    const commandDescription = helper.commandDescription(cmd);
    if (commandDescription.length > 0) {
      output = output.concat([
        helper.boxWrap(
          helper.styleCommandDescription(commandDescription),
          helpWidth
        ),
        ""
      ]);
    }
    const argumentList = helper.visibleArguments(cmd).map((argument) => {
      return callFormatItem(
        helper.styleArgumentTerm(helper.argumentTerm(argument)),
        helper.styleArgumentDescription(helper.argumentDescription(argument))
      );
    });
    output = output.concat(
      this.formatItemList("Arguments:", argumentList, helper)
    );
    const optionGroups = this.groupItems(
      cmd.options,
      helper.visibleOptions(cmd),
      (option) => option.helpGroupHeading ?? "Options:"
    );
    optionGroups.forEach((options, group) => {
      const optionList = options.map((option) => {
        return callFormatItem(
          helper.styleOptionTerm(helper.optionTerm(option)),
          helper.styleOptionDescription(helper.optionDescription(option))
        );
      });
      output = output.concat(this.formatItemList(group, optionList, helper));
    });
    if (helper.showGlobalOptions) {
      const globalOptionList = helper.visibleGlobalOptions(cmd).map((option) => {
        return callFormatItem(
          helper.styleOptionTerm(helper.optionTerm(option)),
          helper.styleOptionDescription(helper.optionDescription(option))
        );
      });
      output = output.concat(
        this.formatItemList("Global Options:", globalOptionList, helper)
      );
    }
    const commandGroups = this.groupItems(
      cmd.commands,
      helper.visibleCommands(cmd),
      (sub) => sub.helpGroup() || "Commands:"
    );
    commandGroups.forEach((commands, group) => {
      const commandList = commands.map((sub) => {
        return callFormatItem(
          helper.styleSubcommandTerm(helper.subcommandTerm(sub)),
          helper.styleSubcommandDescription(helper.subcommandDescription(sub))
        );
      });
      output = output.concat(this.formatItemList(group, commandList, helper));
    });
    return output.join("\n");
  }
  /**
   * Return display width of string, ignoring ANSI escape sequences. Used in padding and wrapping calculations.
   *
   * @param {string} str
   * @returns {number}
   */
  displayWidth(str) {
    return stripVTControlCharacters(str).length;
  }
  /**
   * Style the title for displaying in the help. Called with 'Usage:', 'Options:', etc.
   *
   * @param {string} str
   * @returns {string}
   */
  styleTitle(str) {
    return str;
  }
  styleUsage(str) {
    return str.split(" ").map((word) => {
      if (word === "[options]") return this.styleOptionText(word);
      if (word === "[command]") return this.styleSubcommandText(word);
      if (word[0] === "[" || word[0] === "<")
        return this.styleArgumentText(word);
      return this.styleCommandText(word);
    }).join(" ");
  }
  styleCommandDescription(str) {
    return this.styleDescriptionText(str);
  }
  styleOptionDescription(str) {
    return this.styleDescriptionText(str);
  }
  styleSubcommandDescription(str) {
    return this.styleDescriptionText(str);
  }
  styleArgumentDescription(str) {
    return this.styleDescriptionText(str);
  }
  styleDescriptionText(str) {
    return str;
  }
  styleOptionTerm(str) {
    return this.styleOptionText(str);
  }
  styleSubcommandTerm(str) {
    return str.split(" ").map((word) => {
      if (word === "[options]") return this.styleOptionText(word);
      if (word[0] === "[" || word[0] === "<")
        return this.styleArgumentText(word);
      return this.styleSubcommandText(word);
    }).join(" ");
  }
  styleArgumentTerm(str) {
    return this.styleArgumentText(str);
  }
  styleOptionText(str) {
    return str;
  }
  styleArgumentText(str) {
    return str;
  }
  styleSubcommandText(str) {
    return str;
  }
  styleCommandText(str) {
    return str;
  }
  /**
   * Calculate the pad width from the maximum term length.
   *
   * @param {Command} cmd
   * @param {Help} helper
   * @returns {number}
   */
  padWidth(cmd, helper) {
    return Math.max(
      helper.longestOptionTermLength(cmd, helper),
      helper.longestGlobalOptionTermLength(cmd, helper),
      helper.longestSubcommandTermLength(cmd, helper),
      helper.longestArgumentTermLength(cmd, helper)
    );
  }
  /**
   * Detect manually wrapped and indented strings by checking for line break followed by whitespace.
   *
   * @param {string} str
   * @returns {boolean}
   */
  preformatted(str) {
    return /\n[^\S\r\n]/.test(str);
  }
  /**
   * Format the "item", which consists of a term and description. Pad the term and wrap the description, indenting the following lines.
   *
   * So "TTT", 5, "DDD DDDD DD DDD" might be formatted for this.helpWidth=17 like so:
   *   TTT  DDD DDDD
   *        DD DDD
   *
   * @param {string} term
   * @param {number} termWidth
   * @param {string} description
   * @param {Help} helper
   * @returns {string}
   */
  formatItem(term, termWidth, description, helper) {
    const itemIndent = 2;
    const itemIndentStr = " ".repeat(itemIndent);
    if (!description) return itemIndentStr + term;
    const paddedTerm = term.padEnd(
      termWidth + term.length - helper.displayWidth(term)
    );
    const spacerWidth = 2;
    const helpWidth = this.helpWidth ?? 80;
    const remainingWidth = helpWidth - termWidth - spacerWidth - itemIndent;
    let formattedDescription;
    if (remainingWidth < this.minWidthToWrap || helper.preformatted(description)) {
      formattedDescription = description;
    } else {
      const wrappedDescription = helper.boxWrap(description, remainingWidth);
      formattedDescription = wrappedDescription.replace(
        /\n/g,
        "\n" + " ".repeat(termWidth + spacerWidth)
      );
    }
    return itemIndentStr + paddedTerm + " ".repeat(spacerWidth) + formattedDescription.replace(/\n/g, `
${itemIndentStr}`);
  }
  /**
   * Wrap a string at whitespace, preserving existing line breaks.
   * Wrapping is skipped if the width is less than `minWidthToWrap`.
   *
   * @param {string} str
   * @param {number} width
   * @returns {string}
   */
  boxWrap(str, width) {
    if (width < this.minWidthToWrap) return str;
    const rawLines = str.split(/\r\n|\n/);
    const chunkPattern = /[\s]*[^\s]+/g;
    const wrappedLines = [];
    rawLines.forEach((line) => {
      const chunks = line.match(chunkPattern);
      if (chunks === null) {
        wrappedLines.push("");
        return;
      }
      let sumChunks = [chunks.shift()];
      let sumWidth = this.displayWidth(sumChunks[0]);
      chunks.forEach((chunk) => {
        const visibleWidth = this.displayWidth(chunk);
        if (sumWidth + visibleWidth <= width) {
          sumChunks.push(chunk);
          sumWidth += visibleWidth;
          return;
        }
        wrappedLines.push(sumChunks.join(""));
        const nextChunk = chunk.trimStart();
        sumChunks = [nextChunk];
        sumWidth = this.displayWidth(nextChunk);
      });
      wrappedLines.push(sumChunks.join(""));
    });
    return wrappedLines.join("\n");
  }
};

// node_modules/commander/lib/option.js
var Option = class {
  /**
   * Initialize a new `Option` with the given `flags` and `description`.
   *
   * @param {string} flags
   * @param {string} [description]
   */
  constructor(flags, description) {
    this.flags = flags;
    this.description = description || "";
    this.required = flags.includes("<");
    this.optional = flags.includes("[");
    this.variadic = new RegExp("\\p{ID_Continue}\\.\\.\\.[>\\]]$", "u").test(flags);
    this.mandatory = false;
    const optionFlags = splitOptionFlags(flags);
    this.short = optionFlags.shortFlag;
    this.long = optionFlags.longFlag;
    this.negate = false;
    if (this.long) {
      this.negate = this.long.startsWith("--no-");
    }
    this.defaultValue = void 0;
    this.defaultValueDescription = void 0;
    this.presetArg = void 0;
    this.envVar = void 0;
    this.parseArg = void 0;
    this.hidden = false;
    this.argChoices = void 0;
    this.conflictsWith = [];
    this.implied = void 0;
    this.helpGroupHeading = void 0;
  }
  /**
   * Set the default value, and optionally supply the description to be displayed in the help.
   *
   * @param {*} value
   * @param {string} [description]
   * @return {Option}
   */
  default(value, description) {
    this.defaultValue = value;
    this.defaultValueDescription = description;
    return this;
  }
  /**
   * Preset to use when option used without option-argument, especially optional but also boolean and negated.
   * The custom processing (parseArg) is called.
   *
   * @example
   * new Option('--color').default('GREYSCALE').preset('RGB');
   * new Option('--donate [amount]').preset('20').argParser(parseFloat);
   *
   * @param {*} arg
   * @return {Option}
   */
  preset(arg) {
    this.presetArg = arg;
    return this;
  }
  /**
   * Add option name(s) that conflict with this option.
   * An error will be displayed if conflicting options are found during parsing.
   *
   * @example
   * new Option('--rgb').conflicts('cmyk');
   * new Option('--js').conflicts(['ts', 'jsx']);
   *
   * @param {(string | string[])} names
   * @return {Option}
   */
  conflicts(names2) {
    this.conflictsWith = this.conflictsWith.concat(names2);
    return this;
  }
  /**
   * Specify implied option values for when this option is set and the implied options are not.
   *
   * The custom processing (parseArg) is not called on the implied values.
   *
   * @example
   * program
   *   .addOption(new Option('--log', 'write logging information to file'))
   *   .addOption(new Option('--trace', 'log extra details').implies({ log: 'trace.txt' }));
   *
   * @param {object} impliedOptionValues
   * @return {Option}
   */
  implies(impliedOptionValues) {
    let newImplied = impliedOptionValues;
    if (typeof impliedOptionValues === "string") {
      newImplied = { [impliedOptionValues]: true };
    }
    this.implied = Object.assign(this.implied || {}, newImplied);
    return this;
  }
  /**
   * Set environment variable to check for option value.
   *
   * An environment variable is only used if when processed the current option value is
   * undefined, or the source of the current value is 'default' or 'config' or 'env'.
   *
   * @param {string} name
   * @return {Option}
   */
  env(name) {
    this.envVar = name;
    return this;
  }
  /**
   * Set the custom handler for processing CLI option arguments into option values.
   *
   * @param {Function} [fn]
   * @return {Option}
   */
  argParser(fn) {
    this.parseArg = fn;
    return this;
  }
  /**
   * Whether the option is mandatory and must have a value after parsing.
   *
   * @param {boolean} [mandatory=true]
   * @return {Option}
   */
  makeOptionMandatory(mandatory = true) {
    this.mandatory = !!mandatory;
    return this;
  }
  /**
   * Hide option in help.
   *
   * @param {boolean} [hide=true]
   * @return {Option}
   */
  hideHelp(hide = true) {
    this.hidden = !!hide;
    return this;
  }
  /**
   * @package
   */
  _collectValue(value, previous) {
    if (previous === this.defaultValue || !Array.isArray(previous)) {
      return [value];
    }
    previous.push(value);
    return previous;
  }
  /**
   * Only allow option value to be one of choices.
   *
   * @param {string[]} values
   * @return {Option}
   */
  choices(values) {
    this.argChoices = values.slice();
    this.parseArg = (arg, previous) => {
      if (!this.argChoices.includes(arg)) {
        throw new InvalidArgumentError(
          `Allowed choices are ${this.argChoices.join(", ")}.`
        );
      }
      if (this.variadic) {
        return this._collectValue(arg, previous);
      }
      return arg;
    };
    return this;
  }
  /**
   * Return option name.
   *
   * @return {string}
   */
  name() {
    if (this.long) {
      return this.long.replace(/^--/, "");
    }
    return this.short.replace(/^-/, "");
  }
  /**
   * Return option name, in a camelcase format that can be used
   * as an object attribute key.
   *
   * @return {string}
   */
  attributeName() {
    if (this.negate) {
      return camelcase(this.name().replace(/^no-/, ""));
    }
    return camelcase(this.name());
  }
  /**
   * Set the help group heading.
   *
   * @param {string} heading
   * @return {Option}
   */
  helpGroup(heading) {
    this.helpGroupHeading = heading;
    return this;
  }
  /**
   * Check if `arg` matches the short or long flag.
   *
   * @param {string} arg
   * @return {boolean}
   * @package
   */
  is(arg) {
    return this.short === arg || this.long === arg;
  }
  /**
   * Return whether a boolean option.
   *
   * Options are one of boolean, negated, required argument, or optional argument.
   *
   * @return {boolean}
   * @package
   */
  isBoolean() {
    return !this.required && !this.optional && !this.negate;
  }
};
var DualOptions = class {
  /**
   * @param {Option[]} options
   */
  constructor(options) {
    this.positiveOptions = /* @__PURE__ */ new Map();
    this.negativeOptions = /* @__PURE__ */ new Map();
    this.dualOptions = /* @__PURE__ */ new Set();
    options.forEach((option) => {
      if (option.negate) {
        this.negativeOptions.set(option.attributeName(), option);
      } else {
        this.positiveOptions.set(option.attributeName(), option);
      }
    });
    this.negativeOptions.forEach((value, key) => {
      if (this.positiveOptions.has(key)) {
        this.dualOptions.add(key);
      }
    });
  }
  /**
   * Did the value come from the option, and not from possible matching dual option?
   *
   * @param {*} value
   * @param {Option} option
   * @returns {boolean}
   */
  valueFromOption(value, option) {
    const optionKey = option.attributeName();
    if (!this.dualOptions.has(optionKey)) return true;
    const preset = this.negativeOptions.get(optionKey).presetArg;
    const negativeValue = preset !== void 0 ? preset : false;
    return option.negate === (negativeValue === value);
  }
};
function camelcase(str) {
  return str.split("-").reduce((str2, word) => {
    return str2 + word[0].toUpperCase() + word.slice(1);
  });
}
function splitOptionFlags(flags) {
  let shortFlag;
  let longFlag;
  const shortFlagExp = /^-[^-]$/;
  const longFlagExp = /^--[^-]/;
  const flagParts = flags.split(/[ |,]+/).concat("guard");
  if (shortFlagExp.test(flagParts[0])) shortFlag = flagParts.shift();
  if (longFlagExp.test(flagParts[0])) longFlag = flagParts.shift();
  if (!shortFlag && shortFlagExp.test(flagParts[0]))
    shortFlag = flagParts.shift();
  if (!shortFlag && longFlagExp.test(flagParts[0])) {
    shortFlag = longFlag;
    longFlag = flagParts.shift();
  }
  if (flagParts[0].startsWith("-")) {
    const unsupportedFlag = flagParts[0];
    const baseError = `option creation failed due to '${unsupportedFlag}' in option flags '${flags}'`;
    if (/^-[^-][^-]/.test(unsupportedFlag))
      throw new Error(
        `${baseError}
- a short flag is a single dash and a single character
  - either use a single dash and a single character (for a short flag)
  - or use a double dash for a long option (and can have two, like '--ws, --workspace')`
      );
    if (shortFlagExp.test(unsupportedFlag))
      throw new Error(`${baseError}
- too many short flags`);
    if (longFlagExp.test(unsupportedFlag))
      throw new Error(`${baseError}
- too many long flags`);
    throw new Error(`${baseError}
- unrecognised flag format`);
  }
  if (shortFlag === void 0 && longFlag === void 0)
    throw new Error(
      `option creation failed due to no flags found in '${flags}'.`
    );
  return { shortFlag, longFlag };
}

// node_modules/commander/lib/suggestSimilar.js
var maxDistance = 3;
function editDistance(a, b3) {
  if (Math.abs(a.length - b3.length) > maxDistance)
    return Math.max(a.length, b3.length);
  const d3 = [];
  for (let i = 0; i <= a.length; i++) {
    d3[i] = [i];
  }
  for (let j2 = 0; j2 <= b3.length; j2++) {
    d3[0][j2] = j2;
  }
  for (let j2 = 1; j2 <= b3.length; j2++) {
    for (let i = 1; i <= a.length; i++) {
      let cost;
      if (a[i - 1] === b3[j2 - 1]) {
        cost = 0;
      } else {
        cost = 1;
      }
      d3[i][j2] = Math.min(
        d3[i - 1][j2] + 1,
        // deletion
        d3[i][j2 - 1] + 1,
        // insertion
        d3[i - 1][j2 - 1] + cost
        // substitution
      );
      if (i > 1 && j2 > 1 && a[i - 1] === b3[j2 - 2] && a[i - 2] === b3[j2 - 1]) {
        d3[i][j2] = Math.min(d3[i][j2], d3[i - 2][j2 - 2] + 1);
      }
    }
  }
  return d3[a.length][b3.length];
}
function suggestSimilar(word, candidates) {
  if (!candidates || candidates.length === 0) return "";
  candidates = Array.from(new Set(candidates));
  const searchingOptions = word.startsWith("--");
  if (searchingOptions) {
    word = word.slice(2);
    candidates = candidates.map((candidate) => candidate.slice(2));
  }
  let similar = [];
  let bestDistance = maxDistance;
  const minSimilarity = 0.4;
  candidates.forEach((candidate) => {
    if (candidate.length <= 1) return;
    const distance = editDistance(word, candidate);
    const length = Math.max(word.length, candidate.length);
    const similarity = (length - distance) / length;
    if (similarity > minSimilarity) {
      if (distance < bestDistance) {
        bestDistance = distance;
        similar = [candidate];
      } else if (distance === bestDistance) {
        similar.push(candidate);
      }
    }
  });
  similar.sort((a, b3) => a.localeCompare(b3));
  if (searchingOptions) {
    similar = similar.map((candidate) => `--${candidate}`);
  }
  if (similar.length > 1) {
    return `
(Did you mean one of ${similar.join(", ")}?)`;
  }
  if (similar.length === 1) {
    return `
(Did you mean ${similar[0]}?)`;
  }
  return "";
}

// node_modules/commander/lib/command.js
var Command = class _Command extends EventEmitter {
  /**
   * Initialize a new `Command`.
   *
   * @param {string} [name]
   */
  constructor(name) {
    super();
    this.commands = [];
    this.options = [];
    this.parent = null;
    this._allowUnknownOption = false;
    this._allowExcessArguments = false;
    this.registeredArguments = [];
    this._args = this.registeredArguments;
    this.args = [];
    this.rawArgs = [];
    this.processedArgs = [];
    this._scriptPath = null;
    this._name = name || "";
    this._optionValues = {};
    this._optionValueSources = {};
    this._storeOptionsAsProperties = false;
    this._actionHandler = null;
    this._executableHandler = false;
    this._executableFile = null;
    this._executableDir = null;
    this._defaultCommandName = null;
    this._exitCallback = null;
    this._aliases = [];
    this._combineFlagAndOptionalValue = true;
    this._description = "";
    this._summary = "";
    this._argsDescription = void 0;
    this._enablePositionalOptions = false;
    this._passThroughOptions = false;
    this._lifeCycleHooks = {};
    this._showHelpAfterError = false;
    this._showSuggestionAfterError = true;
    this._savedState = null;
    this._outputConfiguration = {
      writeOut: (str) => process2.stdout.write(str),
      writeErr: (str) => process2.stderr.write(str),
      outputError: (str, write) => write(str),
      getOutHelpWidth: () => process2.stdout.isTTY ? process2.stdout.columns : void 0,
      getErrHelpWidth: () => process2.stderr.isTTY ? process2.stderr.columns : void 0,
      getOutHasColors: () => useColor() ?? (process2.stdout.isTTY && process2.stdout.hasColors?.()),
      getErrHasColors: () => useColor() ?? (process2.stderr.isTTY && process2.stderr.hasColors?.()),
      stripColor: (str) => stripVTControlCharacters2(str)
    };
    this._hidden = false;
    this._helpOption = void 0;
    this._addImplicitHelpCommand = void 0;
    this._helpCommand = void 0;
    this._helpConfiguration = {};
    this._helpGroupHeading = void 0;
    this._defaultCommandGroup = void 0;
    this._defaultOptionGroup = void 0;
  }
  /**
   * Copy settings that are useful to have in common across root command and subcommands.
   *
   * (Used internally when adding a command using `.command()` so subcommands inherit parent settings.)
   *
   * @param {Command} sourceCommand
   * @return {Command} `this` command for chaining
   */
  copyInheritedSettings(sourceCommand) {
    this._outputConfiguration = sourceCommand._outputConfiguration;
    this._helpOption = sourceCommand._helpOption;
    this._helpCommand = sourceCommand._helpCommand;
    this._helpConfiguration = sourceCommand._helpConfiguration;
    this._exitCallback = sourceCommand._exitCallback;
    this._storeOptionsAsProperties = sourceCommand._storeOptionsAsProperties;
    this._combineFlagAndOptionalValue = sourceCommand._combineFlagAndOptionalValue;
    this._allowExcessArguments = sourceCommand._allowExcessArguments;
    this._enablePositionalOptions = sourceCommand._enablePositionalOptions;
    this._showHelpAfterError = sourceCommand._showHelpAfterError;
    this._showSuggestionAfterError = sourceCommand._showSuggestionAfterError;
    return this;
  }
  /**
   * @returns {Command[]}
   * @private
   */
  _getCommandAndAncestors() {
    const result = [];
    for (let command = this; command; command = command.parent) {
      result.push(command);
    }
    return result;
  }
  /**
   * Define a command.
   *
   * There are two styles of command: pay attention to where to put the description.
   *
   * @example
   * // Command implemented using action handler (description is supplied separately to `.command`)
   * program
   *   .command('clone <source> [destination]')
   *   .description('clone a repository into a newly created directory')
   *   .action((source, destination) => {
   *     console.log('clone command called');
   *   });
   *
   * // Command implemented using separate executable file (description is second parameter to `.command`)
   * program
   *   .command('start <service>', 'start named service')
   *   .command('stop [service]', 'stop named service, or all if no name supplied');
   *
   * @param {string} nameAndArgs - command name and arguments, args are `<required>` or `[optional]` and last may also be `variadic...`
   * @param {(object | string)} [actionOptsOrExecDesc] - configuration options (for action), or description (for executable)
   * @param {object} [execOpts] - configuration options (for executable)
   * @return {Command} returns new command for action handler, or `this` for executable command
   */
  command(nameAndArgs, actionOptsOrExecDesc, execOpts) {
    let desc = actionOptsOrExecDesc;
    let opts = execOpts;
    if (typeof desc === "object" && desc !== null) {
      opts = desc;
      desc = null;
    }
    opts = opts || {};
    const [, name, args] = nameAndArgs.match(/([^ ]+) *(.*)/);
    const cmd = this.createCommand(name);
    if (desc) {
      cmd.description(desc);
      cmd._executableHandler = true;
    }
    if (opts.isDefault) this._defaultCommandName = cmd._name;
    cmd._hidden = !!(opts.noHelp || opts.hidden);
    cmd._executableFile = opts.executableFile || null;
    if (args) cmd.arguments(args);
    this._registerCommand(cmd);
    cmd.parent = this;
    cmd.copyInheritedSettings(this);
    if (desc) return this;
    return cmd;
  }
  /**
   * Factory routine to create a new unattached command.
   *
   * See .command() for creating an attached subcommand, which uses this routine to
   * create the command. You can override createCommand to customise subcommands.
   *
   * @param {string} [name]
   * @return {Command} new command
   */
  createCommand(name) {
    return new _Command(name);
  }
  /**
   * You can customise the help with a subclass of Help by overriding createHelp,
   * or by overriding Help properties using configureHelp().
   *
   * @return {Help}
   */
  createHelp() {
    return Object.assign(new Help(), this.configureHelp());
  }
  /**
   * You can customise the help by overriding Help properties using configureHelp(),
   * or with a subclass of Help by overriding createHelp().
   *
   * @param {object} [configuration] - configuration options
   * @return {(Command | object)} `this` command for chaining, or stored configuration
   */
  configureHelp(configuration) {
    if (configuration === void 0) return this._helpConfiguration;
    this._helpConfiguration = configuration;
    return this;
  }
  /**
   * The default output goes to stdout and stderr. You can customise this for special
   * applications. You can also customise the display of errors by overriding outputError.
   *
   * The configuration properties are all functions:
   *
   *     // change how output being written, defaults to stdout and stderr
   *     writeOut(str)
   *     writeErr(str)
   *     // change how output being written for errors, defaults to writeErr
   *     outputError(str, write) // used for displaying errors and not used for displaying help
   *     // specify width for wrapping help
   *     getOutHelpWidth()
   *     getErrHelpWidth()
   *     // color support, currently only used with Help
   *     getOutHasColors()
   *     getErrHasColors()
   *     stripColor() // used to remove ANSI escape codes if output does not have colors
   *
   * @param {object} [configuration] - configuration options
   * @return {(Command | object)} `this` command for chaining, or stored configuration
   */
  configureOutput(configuration) {
    if (configuration === void 0) return this._outputConfiguration;
    this._outputConfiguration = {
      ...this._outputConfiguration,
      ...configuration
    };
    return this;
  }
  /**
   * Display the help or a custom message after an error occurs.
   *
   * @param {(boolean|string)} [displayHelp]
   * @return {Command} `this` command for chaining
   */
  showHelpAfterError(displayHelp = true) {
    if (typeof displayHelp !== "string") displayHelp = !!displayHelp;
    this._showHelpAfterError = displayHelp;
    return this;
  }
  /**
   * Display suggestion of similar commands for unknown commands, or options for unknown options.
   *
   * @param {boolean} [displaySuggestion]
   * @return {Command} `this` command for chaining
   */
  showSuggestionAfterError(displaySuggestion = true) {
    this._showSuggestionAfterError = !!displaySuggestion;
    return this;
  }
  /**
   * Add a prepared subcommand.
   *
   * See .command() for creating an attached subcommand which inherits settings from its parent.
   *
   * @param {Command} cmd - new subcommand
   * @param {object} [opts] - configuration options
   * @return {Command} `this` command for chaining
   */
  addCommand(cmd, opts) {
    if (!cmd._name) {
      throw new Error(`Command passed to .addCommand() must have a name
- specify the name in Command constructor or using .name()`);
    }
    opts = opts || {};
    if (opts.isDefault) this._defaultCommandName = cmd._name;
    if (opts.noHelp || opts.hidden) cmd._hidden = true;
    this._registerCommand(cmd);
    cmd.parent = this;
    cmd._checkForBrokenPassThrough();
    return this;
  }
  /**
   * Factory routine to create a new unattached argument.
   *
   * See .argument() for creating an attached argument, which uses this routine to
   * create the argument. You can override createArgument to return a custom argument.
   *
   * @param {string} name
   * @param {string} [description]
   * @return {Argument} new argument
   */
  createArgument(name, description) {
    return new Argument(name, description);
  }
  /**
   * Define argument syntax for command.
   *
   * The default is that the argument is required, and you can explicitly
   * indicate this with <> around the name. Put [] around the name for an optional argument.
   *
   * @example
   * program.argument('<input-file>');
   * program.argument('[output-file]');
   *
   * @param {string} name
   * @param {string} [description]
   * @param {(Function|*)} [parseArg] - custom argument processing function or default value
   * @param {*} [defaultValue]
   * @return {Command} `this` command for chaining
   */
  argument(name, description, parseArg, defaultValue) {
    const argument = this.createArgument(name, description);
    if (typeof parseArg === "function") {
      argument.default(defaultValue).argParser(parseArg);
    } else {
      argument.default(parseArg);
    }
    this.addArgument(argument);
    return this;
  }
  /**
   * Define argument syntax for command, adding multiple at once (without descriptions).
   *
   * See also .argument().
   *
   * @example
   * program.arguments('<cmd> [env]');
   *
   * @param {string} names
   * @return {Command} `this` command for chaining
   */
  arguments(names2) {
    names2.trim().split(/ +/).forEach((detail) => {
      this.argument(detail);
    });
    return this;
  }
  /**
   * Define argument syntax for command, adding a prepared argument.
   *
   * @param {Argument} argument
   * @return {Command} `this` command for chaining
   */
  addArgument(argument) {
    const previousArgument = this.registeredArguments.slice(-1)[0];
    if (previousArgument?.variadic) {
      throw new Error(
        `only the last argument can be variadic '${previousArgument.name()}'`
      );
    }
    if (argument.required && argument.defaultValue !== void 0 && argument.parseArg === void 0) {
      throw new Error(
        `a default value for a required argument is never used: '${argument.name()}'`
      );
    }
    this.registeredArguments.push(argument);
    return this;
  }
  /**
   * Customise or override default help command. By default a help command is automatically added if your command has subcommands.
   *
   * @example
   *    program.helpCommand('help [cmd]');
   *    program.helpCommand('help [cmd]', 'show help');
   *    program.helpCommand(false); // suppress default help command
   *    program.helpCommand(true); // add help command even if no subcommands
   *
   * @param {string|boolean} enableOrNameAndArgs - enable with custom name and/or arguments, or boolean to override whether added
   * @param {string} [description] - custom description
   * @return {Command} `this` command for chaining
   */
  helpCommand(enableOrNameAndArgs, description) {
    if (typeof enableOrNameAndArgs === "boolean") {
      this._addImplicitHelpCommand = enableOrNameAndArgs;
      if (enableOrNameAndArgs && this._defaultCommandGroup) {
        this._initCommandGroup(this._getHelpCommand());
      }
      return this;
    }
    const nameAndArgs = enableOrNameAndArgs ?? "help [command]";
    const [, helpName, helpArgs] = nameAndArgs.match(/([^ ]+) *(.*)/);
    const helpDescription = description ?? "display help for command";
    const helpCommand = this.createCommand(helpName);
    helpCommand.helpOption(false);
    if (helpArgs) helpCommand.arguments(helpArgs);
    if (helpDescription) helpCommand.description(helpDescription);
    this._addImplicitHelpCommand = true;
    this._helpCommand = helpCommand;
    if (enableOrNameAndArgs || description) this._initCommandGroup(helpCommand);
    return this;
  }
  /**
   * Add prepared custom help command.
   *
   * @param {(Command|string|boolean)} helpCommand - custom help command, or deprecated enableOrNameAndArgs as for `.helpCommand()`
   * @param {string} [deprecatedDescription] - deprecated custom description used with custom name only
   * @return {Command} `this` command for chaining
   */
  addHelpCommand(helpCommand, deprecatedDescription) {
    if (typeof helpCommand !== "object") {
      this.helpCommand(helpCommand, deprecatedDescription);
      return this;
    }
    this._addImplicitHelpCommand = true;
    this._helpCommand = helpCommand;
    this._initCommandGroup(helpCommand);
    return this;
  }
  /**
   * Lazy create help command.
   *
   * @return {(Command|null)}
   * @package
   */
  _getHelpCommand() {
    const hasImplicitHelpCommand = this._addImplicitHelpCommand ?? (this.commands.length && !this._actionHandler && !this._findCommand("help"));
    if (hasImplicitHelpCommand) {
      if (this._helpCommand === void 0) {
        this.helpCommand(void 0, void 0);
      }
      return this._helpCommand;
    }
    return null;
  }
  /**
   * Add hook for life cycle event.
   *
   * @param {string} event
   * @param {Function} listener
   * @return {Command} `this` command for chaining
   */
  hook(event, listener) {
    const allowedValues = ["preSubcommand", "preAction", "postAction"];
    if (!allowedValues.includes(event)) {
      throw new Error(`Unexpected value for event passed to hook : '${event}'.
Expecting one of '${allowedValues.join("', '")}'`);
    }
    if (this._lifeCycleHooks[event]) {
      this._lifeCycleHooks[event].push(listener);
    } else {
      this._lifeCycleHooks[event] = [listener];
    }
    return this;
  }
  /**
   * Register callback to use as replacement for calling process.exit.
   *
   * @param {Function} [fn] optional callback which will be passed a CommanderError, defaults to throwing
   * @return {Command} `this` command for chaining
   */
  exitOverride(fn) {
    if (fn) {
      this._exitCallback = fn;
    } else {
      this._exitCallback = (err) => {
        if (err.code !== "commander.executeSubCommandAsync") {
          throw err;
        } else {
        }
      };
    }
    return this;
  }
  /**
   * Call process.exit, and _exitCallback if defined.
   *
   * @param {number} exitCode exit code for using with process.exit
   * @param {string} code an id string representing the error
   * @param {string} message human-readable description of the error
   * @return never
   * @private
   */
  _exit(exitCode, code, message) {
    if (this._exitCallback) {
      this._exitCallback(new CommanderError(exitCode, code, message));
    }
    process2.exit(exitCode);
  }
  /**
   * Register callback `fn` for the command.
   *
   * @example
   * program
   *   .command('serve')
   *   .description('start service')
   *   .action(function() {
   *      // do work here
   *   });
   *
   * @param {Function} fn
   * @return {Command} `this` command for chaining
   */
  action(fn) {
    const listener = (args) => {
      const expectedArgsCount = this.registeredArguments.length;
      const actionArgs = args.slice(0, expectedArgsCount);
      if (this._storeOptionsAsProperties) {
        actionArgs[expectedArgsCount] = this;
      } else {
        actionArgs[expectedArgsCount] = this.opts();
      }
      actionArgs.push(this);
      return fn.apply(this, actionArgs);
    };
    this._actionHandler = listener;
    return this;
  }
  /**
   * Factory routine to create a new unattached option.
   *
   * See .option() for creating an attached option, which uses this routine to
   * create the option. You can override createOption to return a custom option.
   *
   * @param {string} flags
   * @param {string} [description]
   * @return {Option} new option
   */
  createOption(flags, description) {
    return new Option(flags, description);
  }
  /**
   * Wrap parseArgs to catch 'commander.invalidArgument'.
   *
   * @param {(Option | Argument)} target
   * @param {string} value
   * @param {*} previous
   * @param {string} invalidArgumentMessage
   * @private
   */
  _callParseArg(target2, value, previous, invalidArgumentMessage) {
    try {
      return target2.parseArg(value, previous);
    } catch (err) {
      if (err.code === "commander.invalidArgument") {
        const message = `${invalidArgumentMessage} ${err.message}`;
        this.error(message, { exitCode: err.exitCode, code: err.code });
      }
      throw err;
    }
  }
  /**
   * Check for option flag conflicts.
   * Register option if no conflicts found, or throw on conflict.
   *
   * @param {Option} option
   * @private
   */
  _registerOption(option) {
    const matchingOption = option.short && this._findOption(option.short) || option.long && this._findOption(option.long);
    if (matchingOption) {
      const matchingFlag = option.long && this._findOption(option.long) ? option.long : option.short;
      throw new Error(`Cannot add option '${option.flags}'${this._name && ` to command '${this._name}'`} due to conflicting flag '${matchingFlag}'
-  already used by option '${matchingOption.flags}'`);
    }
    this._initOptionGroup(option);
    this.options.push(option);
  }
  /**
   * Check for command name and alias conflicts with existing commands.
   * Register command if no conflicts found, or throw on conflict.
   *
   * @param {Command} command
   * @private
   */
  _registerCommand(command) {
    const knownBy = (cmd) => {
      return [cmd.name()].concat(cmd.aliases());
    };
    const alreadyUsed = knownBy(command).find(
      (name) => this._findCommand(name)
    );
    if (alreadyUsed) {
      const existingCmd = knownBy(this._findCommand(alreadyUsed)).join("|");
      const newCmd = knownBy(command).join("|");
      throw new Error(
        `cannot add command '${newCmd}' as already have command '${existingCmd}'`
      );
    }
    this._initCommandGroup(command);
    this.commands.push(command);
  }
  /**
   * Add an option.
   *
   * @param {Option} option
   * @return {Command} `this` command for chaining
   */
  addOption(option) {
    this._registerOption(option);
    const oname = option.name();
    const name = option.attributeName();
    if (option.defaultValue !== void 0) {
      this.setOptionValueWithSource(name, option.defaultValue, "default");
    }
    const handleOptionValue = (val, invalidValueMessage, valueSource) => {
      if (val == null && option.presetArg !== void 0) {
        val = option.presetArg;
      }
      const oldValue = this.getOptionValue(name);
      if (val !== null && option.parseArg) {
        val = this._callParseArg(option, val, oldValue, invalidValueMessage);
      } else if (val !== null && option.variadic) {
        val = option._collectValue(val, oldValue);
      }
      if (val == null) {
        if (option.negate) {
          val = false;
        } else if (option.isBoolean() || option.optional) {
          val = true;
        } else {
          val = "";
        }
      }
      this.setOptionValueWithSource(name, val, valueSource);
    };
    this.on("option:" + oname, (val) => {
      const invalidValueMessage = `error: option '${option.flags}' argument '${val}' is invalid.`;
      handleOptionValue(val, invalidValueMessage, "cli");
    });
    if (option.envVar) {
      this.on("optionEnv:" + oname, (val) => {
        const invalidValueMessage = `error: option '${option.flags}' value '${val}' from env '${option.envVar}' is invalid.`;
        handleOptionValue(val, invalidValueMessage, "env");
      });
    }
    return this;
  }
  /**
   * Internal implementation shared by .option() and .requiredOption()
   *
   * @return {Command} `this` command for chaining
   * @private
   */
  _optionEx(config, flags, description, fn, defaultValue) {
    if (typeof flags === "object" && flags instanceof Option) {
      throw new Error(
        "To add an Option object use addOption() instead of option() or requiredOption()"
      );
    }
    const option = this.createOption(flags, description);
    option.makeOptionMandatory(!!config.mandatory);
    if (typeof fn === "function") {
      option.default(defaultValue).argParser(fn);
    } else if (fn instanceof RegExp) {
      const regex = fn;
      fn = (val, def) => {
        const m2 = regex.exec(val);
        return m2 ? m2[0] : def;
      };
      option.default(defaultValue).argParser(fn);
    } else {
      option.default(fn);
    }
    return this.addOption(option);
  }
  /**
   * Define option with `flags`, `description`, and optional argument parsing function or `defaultValue` or both.
   *
   * The `flags` string contains the short and/or long flags, separated by comma, a pipe or space. A required
   * option-argument is indicated by `<>` and an optional option-argument by `[]`.
   *
   * See the README for more details, and see also addOption() and requiredOption().
   *
   * @example
   * program
   *     .option('-p, --pepper', 'add pepper')
   *     .option('--pt, --pizza-type <TYPE>', 'type of pizza') // required option-argument
   *     .option('-c, --cheese [CHEESE]', 'add extra cheese', 'mozzarella') // optional option-argument with default
   *     .option('-t, --tip <VALUE>', 'add tip to purchase cost', parseFloat) // custom parse function
   *
   * @param {string} flags
   * @param {string} [description]
   * @param {(Function|*)} [parseArg] - custom option processing function or default value
   * @param {*} [defaultValue]
   * @return {Command} `this` command for chaining
   */
  option(flags, description, parseArg, defaultValue) {
    return this._optionEx({}, flags, description, parseArg, defaultValue);
  }
  /**
   * Add a required option which must have a value after parsing. This usually means
   * the option must be specified on the command line. (Otherwise the same as .option().)
   *
   * The `flags` string contains the short and/or long flags, separated by comma, a pipe or space.
   *
   * @param {string} flags
   * @param {string} [description]
   * @param {(Function|*)} [parseArg] - custom option processing function or default value
   * @param {*} [defaultValue]
   * @return {Command} `this` command for chaining
   */
  requiredOption(flags, description, parseArg, defaultValue) {
    return this._optionEx(
      { mandatory: true },
      flags,
      description,
      parseArg,
      defaultValue
    );
  }
  /**
   * Alter parsing of short flags with optional values.
   *
   * @example
   * // for `.option('-f,--flag [value]'):
   * program.combineFlagAndOptionalValue(true);  // `-f80` is treated like `--flag=80`, this is the default behaviour
   * program.combineFlagAndOptionalValue(false) // `-fb` is treated like `-f -b`
   *
   * @param {boolean} [combine] - if `true` or omitted, an optional value can be specified directly after the flag.
   * @return {Command} `this` command for chaining
   */
  combineFlagAndOptionalValue(combine = true) {
    this._combineFlagAndOptionalValue = !!combine;
    return this;
  }
  /**
   * Allow unknown options on the command line.
   *
   * @param {boolean} [allowUnknown] - if `true` or omitted, no error will be thrown for unknown options.
   * @return {Command} `this` command for chaining
   */
  allowUnknownOption(allowUnknown = true) {
    this._allowUnknownOption = !!allowUnknown;
    return this;
  }
  /**
   * Allow excess command-arguments on the command line. Pass false to make excess arguments an error.
   *
   * @param {boolean} [allowExcess] - if `true` or omitted, no error will be thrown for excess arguments.
   * @return {Command} `this` command for chaining
   */
  allowExcessArguments(allowExcess = true) {
    this._allowExcessArguments = !!allowExcess;
    return this;
  }
  /**
   * Enable positional options. Positional means global options are specified before subcommands which lets
   * subcommands reuse the same option names, and also enables subcommands to turn on passThroughOptions.
   * The default behaviour is non-positional and global options may appear anywhere on the command line.
   *
   * @param {boolean} [positional]
   * @return {Command} `this` command for chaining
   */
  enablePositionalOptions(positional = true) {
    this._enablePositionalOptions = !!positional;
    return this;
  }
  /**
   * Pass through options that come after command-arguments rather than treat them as command-options,
   * so actual command-options come before command-arguments. Turning this on for a subcommand requires
   * positional options to have been enabled on the program (parent commands).
   * The default behaviour is non-positional and options may appear before or after command-arguments.
   *
   * @param {boolean} [passThrough] for unknown options.
   * @return {Command} `this` command for chaining
   */
  passThroughOptions(passThrough = true) {
    this._passThroughOptions = !!passThrough;
    this._checkForBrokenPassThrough();
    return this;
  }
  /**
   * @private
   */
  _checkForBrokenPassThrough() {
    if (this.parent && this._passThroughOptions && !this.parent._enablePositionalOptions) {
      throw new Error(
        `passThroughOptions cannot be used for '${this._name}' without turning on enablePositionalOptions for parent command(s)`
      );
    }
  }
  /**
   * Whether to store option values as properties on command object,
   * or store separately (specify false). In both cases the option values can be accessed using .opts().
   *
   * @param {boolean} [storeAsProperties=true]
   * @return {Command} `this` command for chaining
   */
  storeOptionsAsProperties(storeAsProperties = true) {
    if (this.options.length) {
      throw new Error("call .storeOptionsAsProperties() before adding options");
    }
    if (Object.keys(this._optionValues).length) {
      throw new Error(
        "call .storeOptionsAsProperties() before setting option values"
      );
    }
    this._storeOptionsAsProperties = !!storeAsProperties;
    return this;
  }
  /**
   * Retrieve option value.
   *
   * @param {string} key
   * @return {object} value
   */
  getOptionValue(key) {
    if (this._storeOptionsAsProperties) {
      return this[key];
    }
    return this._optionValues[key];
  }
  /**
   * Store option value.
   *
   * @param {string} key
   * @param {object} value
   * @return {Command} `this` command for chaining
   */
  setOptionValue(key, value) {
    return this.setOptionValueWithSource(key, value, void 0);
  }
  /**
   * Store option value and where the value came from.
   *
   * @param {string} key
   * @param {object} value
   * @param {string} source - expected values are default/config/env/cli/implied
   * @return {Command} `this` command for chaining
   */
  setOptionValueWithSource(key, value, source) {
    if (this._storeOptionsAsProperties) {
      this[key] = value;
    } else {
      this._optionValues[key] = value;
    }
    this._optionValueSources[key] = source;
    return this;
  }
  /**
   * Get source of option value.
   * Expected values are default | config | env | cli | implied
   *
   * @param {string} key
   * @return {string}
   */
  getOptionValueSource(key) {
    return this._optionValueSources[key];
  }
  /**
   * Get source of option value. See also .optsWithGlobals().
   * Expected values are default | config | env | cli | implied
   *
   * @param {string} key
   * @return {string}
   */
  getOptionValueSourceWithGlobals(key) {
    let source;
    this._getCommandAndAncestors().forEach((cmd) => {
      if (Object.hasOwn(cmd._optionValueSources, key)) {
        source = cmd.getOptionValueSource(key);
      }
    });
    return source;
  }
  /**
   * Get user arguments from implied or explicit arguments.
   * Side-effects: set _scriptPath if args included script. Used for default program name, and subcommand searches.
   *
   * @private
   */
  _prepareUserArgs(argv, parseOptions) {
    if (argv !== void 0 && !Array.isArray(argv)) {
      throw new Error("first parameter to parse must be array or undefined");
    }
    parseOptions = parseOptions || {};
    if (argv === void 0 && parseOptions.from === void 0) {
      if (process2.versions?.electron) {
        parseOptions.from = "electron";
      }
      const execArgv = process2.execArgv ?? [];
      if (execArgv.includes("-e") || execArgv.includes("--eval") || execArgv.includes("-p") || execArgv.includes("--print")) {
        parseOptions.from = "eval";
      }
    }
    if (argv === void 0) {
      argv = process2.argv;
    }
    this.rawArgs = argv.slice();
    let userArgs;
    switch (parseOptions.from) {
      case void 0:
      case "node":
        this._scriptPath = argv[1];
        userArgs = argv.slice(2);
        break;
      case "electron":
        if (process2.defaultApp) {
          this._scriptPath = argv[1];
          userArgs = argv.slice(2);
        } else {
          userArgs = argv.slice(1);
        }
        break;
      case "user":
        userArgs = argv.slice(0);
        break;
      case "eval":
        userArgs = argv.slice(1);
        break;
      default:
        throw new Error(
          `unexpected parse option { from: '${parseOptions.from}' }`
        );
    }
    if (!this._name && this._scriptPath)
      this.nameFromFilename(this._scriptPath);
    this._name = this._name || "program";
    return userArgs;
  }
  /**
   * Parse `argv`, setting options and invoking commands when defined.
   *
   * Use parseAsync instead of parse if any of your action handlers are async.
   *
   * Call with no parameters to parse `process.argv`. Detects Electron and special node options like `node --eval`. Easy mode!
   *
   * Or call with an array of strings to parse, and optionally where the user arguments start by specifying where the arguments are `from`:
   * - `'node'`: default, `argv[0]` is the application and `argv[1]` is the script being run, with user arguments after that
   * - `'electron'`: `argv[0]` is the application and `argv[1]` varies depending on whether the electron application is packaged
   * - `'user'`: just user arguments
   *
   * @example
   * program.parse(); // parse process.argv and auto-detect electron and special node flags
   * program.parse(process.argv); // assume argv[0] is app and argv[1] is script
   * program.parse(my-args, { from: 'user' }); // just user supplied arguments, nothing special about argv[0]
   *
   * @param {string[]} [argv] - optional, defaults to process.argv
   * @param {object} [parseOptions] - optionally specify style of options with from: node/user/electron
   * @param {string} [parseOptions.from] - where the args are from: 'node', 'user', 'electron'
   * @return {Command} `this` command for chaining
   */
  parse(argv, parseOptions) {
    this._prepareForParse();
    const userArgs = this._prepareUserArgs(argv, parseOptions);
    this._parseCommand([], userArgs);
    return this;
  }
  /**
   * Parse `argv`, setting options and invoking commands when defined.
   *
   * Call with no parameters to parse `process.argv`. Detects Electron and special node options like `node --eval`. Easy mode!
   *
   * Or call with an array of strings to parse, and optionally where the user arguments start by specifying where the arguments are `from`:
   * - `'node'`: default, `argv[0]` is the application and `argv[1]` is the script being run, with user arguments after that
   * - `'electron'`: `argv[0]` is the application and `argv[1]` varies depending on whether the electron application is packaged
   * - `'user'`: just user arguments
   *
   * @example
   * await program.parseAsync(); // parse process.argv and auto-detect electron and special node flags
   * await program.parseAsync(process.argv); // assume argv[0] is app and argv[1] is script
   * await program.parseAsync(my-args, { from: 'user' }); // just user supplied arguments, nothing special about argv[0]
   *
   * @param {string[]} [argv]
   * @param {object} [parseOptions]
   * @param {string} parseOptions.from - where the args are from: 'node', 'user', 'electron'
   * @return {Promise}
   */
  async parseAsync(argv, parseOptions) {
    this._prepareForParse();
    const userArgs = this._prepareUserArgs(argv, parseOptions);
    await this._parseCommand([], userArgs);
    return this;
  }
  _prepareForParse() {
    if (this._savedState === null) {
      this.options.filter(
        (option) => option.negate && option.defaultValue === void 0 && this.getOptionValue(option.attributeName()) === void 0
      ).forEach((option) => {
        const positiveLongFlag = option.long.replace(/^--no-/, "--");
        if (!this._findOption(positiveLongFlag)) {
          this.setOptionValueWithSource(
            option.attributeName(),
            true,
            "default"
          );
        }
      });
      this.saveStateBeforeParse();
    } else {
      this.restoreStateBeforeParse();
    }
  }
  /**
   * Called the first time parse is called to save state and allow a restore before subsequent calls to parse.
   * Not usually called directly, but available for subclasses to save their custom state.
   *
   * This is called in a lazy way. Only commands used in parsing chain will have state saved.
   */
  saveStateBeforeParse() {
    this._savedState = {
      // name is stable if supplied by author, but may be unspecified for root command and deduced during parsing
      _name: this._name,
      // option values before parse have default values (including false for negated options)
      // shallow clones
      _optionValues: { ...this._optionValues },
      _optionValueSources: { ...this._optionValueSources }
    };
  }
  /**
   * Restore state before parse for calls after the first.
   * Not usually called directly, but available for subclasses to save their custom state.
   *
   * This is called in a lazy way. Only commands used in parsing chain will have state restored.
   */
  restoreStateBeforeParse() {
    if (this._storeOptionsAsProperties)
      throw new Error(`Can not call parse again when storeOptionsAsProperties is true.
- either make a new Command for each call to parse, or stop storing options as properties`);
    this._name = this._savedState._name;
    this._scriptPath = null;
    this.rawArgs = [];
    this._optionValues = { ...this._savedState._optionValues };
    this._optionValueSources = { ...this._savedState._optionValueSources };
    this.args = [];
    this.processedArgs = [];
  }
  /**
   * Throw if expected executable is missing. Add lots of help for author.
   *
   * @param {string} executableFile
   * @param {string} executableDir
   * @param {string} subcommandName
   */
  _checkForMissingExecutable(executableFile, executableDir, subcommandName) {
    if (fs.existsSync(executableFile)) return;
    const executableDirMessage = executableDir ? `searched for local subcommand relative to directory '${executableDir}'` : "no directory for search for local subcommand, use .executableDir() to supply a custom directory";
    const executableMissing = `'${executableFile}' does not exist
 - if '${subcommandName}' is not meant to be an executable command, remove description parameter from '.command()' and use '.description()' instead
 - if the default executable name is not suitable, use the executableFile option to supply a custom name or path
 - ${executableDirMessage}`;
    throw new Error(executableMissing);
  }
  /**
   * Execute a sub-command executable.
   *
   * @private
   */
  _executeSubCommand(subcommand, args) {
    args = args.slice();
    const sourceExt = [".js", ".ts", ".tsx", ".mjs", ".cjs"];
    function findFile(baseDir, baseName) {
      const localBin = path.resolve(baseDir, baseName);
      if (fs.existsSync(localBin)) return localBin;
      if (sourceExt.includes(path.extname(baseName))) return void 0;
      const foundExt = sourceExt.find(
        (ext) => fs.existsSync(`${localBin}${ext}`)
      );
      if (foundExt) return `${localBin}${foundExt}`;
      return void 0;
    }
    this._checkForMissingMandatoryOptions();
    this._checkForConflictingOptions();
    let executableFile = subcommand._executableFile || `${this._name}-${subcommand._name}`;
    let executableDir = this._executableDir || "";
    if (this._scriptPath) {
      let resolvedScriptPath;
      try {
        resolvedScriptPath = fs.realpathSync(this._scriptPath);
      } catch {
        resolvedScriptPath = this._scriptPath;
      }
      executableDir = path.resolve(
        path.dirname(resolvedScriptPath),
        executableDir
      );
    }
    if (executableDir) {
      let localFile = findFile(executableDir, executableFile);
      if (!localFile && !subcommand._executableFile && this._scriptPath) {
        const legacyName = path.basename(
          this._scriptPath,
          path.extname(this._scriptPath)
        );
        if (legacyName !== this._name) {
          localFile = findFile(
            executableDir,
            `${legacyName}-${subcommand._name}`
          );
        }
      }
      executableFile = localFile || executableFile;
    }
    const launchWithNode = sourceExt.includes(path.extname(executableFile));
    let proc;
    if (process2.platform !== "win32") {
      if (launchWithNode) {
        args.unshift(executableFile);
        args = incrementNodeInspectorPort(process2.execArgv).concat(args);
        proc = childProcess.spawn(process2.argv[0], args, { stdio: "inherit" });
      } else {
        proc = childProcess.spawn(executableFile, args, { stdio: "inherit" });
      }
    } else {
      this._checkForMissingExecutable(
        executableFile,
        executableDir,
        subcommand._name
      );
      args.unshift(executableFile);
      args = incrementNodeInspectorPort(process2.execArgv).concat(args);
      proc = childProcess.spawn(process2.execPath, args, { stdio: "inherit" });
    }
    if (!proc.killed) {
      const signals = ["SIGUSR1", "SIGUSR2", "SIGTERM", "SIGINT", "SIGHUP"];
      signals.forEach((signal) => {
        process2.on(signal, () => {
          if (proc.killed === false && proc.exitCode === null) {
            proc.kill(signal);
          }
        });
      });
    }
    const exitCallback = this._exitCallback;
    proc.on("close", (code) => {
      code = code ?? 1;
      if (!exitCallback) {
        process2.exit(code);
      } else {
        exitCallback(
          new CommanderError(
            code,
            "commander.executeSubCommandAsync",
            "(close)"
          )
        );
      }
    });
    proc.on("error", (err) => {
      if (err.code === "ENOENT") {
        this._checkForMissingExecutable(
          executableFile,
          executableDir,
          subcommand._name
        );
      } else if (err.code === "EACCES") {
        throw new Error(`'${executableFile}' not executable`);
      }
      if (!exitCallback) {
        process2.exit(1);
      } else {
        const wrappedError = new CommanderError(
          1,
          "commander.executeSubCommandAsync",
          "(error)"
        );
        wrappedError.nestedError = err;
        exitCallback(wrappedError);
      }
    });
    this.runningCommand = proc;
  }
  /**
   * @private
   */
  _dispatchSubcommand(commandName, operands, unknown) {
    const subCommand = this._findCommand(commandName);
    if (!subCommand) this.help({ error: true });
    subCommand._prepareForParse();
    let promiseChain;
    promiseChain = this._chainOrCallSubCommandHook(
      promiseChain,
      subCommand,
      "preSubcommand"
    );
    promiseChain = this._chainOrCall(promiseChain, () => {
      if (subCommand._executableHandler) {
        this._executeSubCommand(subCommand, operands.concat(unknown));
      } else {
        return subCommand._parseCommand(operands, unknown);
      }
    });
    return promiseChain;
  }
  /**
   * Invoke help directly if possible, or dispatch if necessary.
   * e.g. help foo
   *
   * @private
   */
  _dispatchHelpCommand(subcommandName) {
    if (!subcommandName) {
      this.help();
    }
    const subCommand = this._findCommand(subcommandName);
    if (subCommand && !subCommand._executableHandler) {
      subCommand.help();
    }
    return this._dispatchSubcommand(
      subcommandName,
      [],
      [this._getHelpOption()?.long ?? this._getHelpOption()?.short ?? "--help"]
    );
  }
  /**
   * Check this.args against expected this.registeredArguments.
   *
   * @private
   */
  _checkNumberOfArguments() {
    this.registeredArguments.forEach((arg, i) => {
      if (arg.required && this.args[i] == null) {
        this.missingArgument(arg.name());
      }
    });
    if (this.registeredArguments.length > 0 && this.registeredArguments[this.registeredArguments.length - 1].variadic) {
      return;
    }
    if (this.args.length > this.registeredArguments.length) {
      this._excessArguments(this.args);
    }
  }
  /**
   * Process this.args using this.registeredArguments and save as this.processedArgs!
   *
   * @private
   */
  _processArguments() {
    const myParseArg = (argument, value, previous) => {
      let parsedValue = value;
      if (value !== null && argument.parseArg) {
        const invalidValueMessage = `error: command-argument value '${value}' is invalid for argument '${argument.name()}'.`;
        parsedValue = this._callParseArg(
          argument,
          value,
          previous,
          invalidValueMessage
        );
      }
      return parsedValue;
    };
    this._checkNumberOfArguments();
    const processedArgs = [];
    this.registeredArguments.forEach((declaredArg, index) => {
      let value = declaredArg.defaultValue;
      if (declaredArg.variadic) {
        if (index < this.args.length) {
          value = this.args.slice(index);
          if (declaredArg.parseArg) {
            value = value.reduce((processed, v2) => {
              return myParseArg(declaredArg, v2, processed);
            }, declaredArg.defaultValue);
          }
        } else if (value === void 0) {
          value = [];
        }
      } else if (index < this.args.length) {
        value = this.args[index];
        if (declaredArg.parseArg) {
          value = myParseArg(declaredArg, value, declaredArg.defaultValue);
        }
      }
      processedArgs[index] = value;
    });
    this.processedArgs = processedArgs;
  }
  /**
   * Once we have a promise we chain, but call synchronously until then.
   *
   * @param {(Promise|undefined)} promise
   * @param {Function} fn
   * @return {(Promise|undefined)}
   * @private
   */
  _chainOrCall(promise, fn) {
    if (promise?.then && typeof promise.then === "function") {
      return promise.then(() => fn());
    }
    return fn();
  }
  /**
   *
   * @param {(Promise|undefined)} promise
   * @param {string} event
   * @return {(Promise|undefined)}
   * @private
   */
  _chainOrCallHooks(promise, event) {
    let result = promise;
    const hooks = [];
    this._getCommandAndAncestors().reverse().filter((cmd) => cmd._lifeCycleHooks[event] !== void 0).forEach((hookedCommand) => {
      hookedCommand._lifeCycleHooks[event].forEach((callback) => {
        hooks.push({ hookedCommand, callback });
      });
    });
    if (event === "postAction") {
      hooks.reverse();
    }
    hooks.forEach((hookDetail) => {
      result = this._chainOrCall(result, () => {
        return hookDetail.callback(hookDetail.hookedCommand, this);
      });
    });
    return result;
  }
  /**
   *
   * @param {(Promise|undefined)} promise
   * @param {Command} subCommand
   * @param {string} event
   * @return {(Promise|undefined)}
   * @private
   */
  _chainOrCallSubCommandHook(promise, subCommand, event) {
    let result = promise;
    if (this._lifeCycleHooks[event] !== void 0) {
      this._lifeCycleHooks[event].forEach((hook) => {
        result = this._chainOrCall(result, () => {
          return hook(this, subCommand);
        });
      });
    }
    return result;
  }
  /**
   * Process arguments in context of this command.
   * Returns action result, in case it is a promise.
   *
   * @private
   */
  _parseCommand(operands, unknown) {
    const parsed = this.parseOptions(unknown);
    this._parseOptionsEnv();
    this._parseOptionsImplied();
    operands = operands.concat(parsed.operands);
    unknown = parsed.unknown;
    this.args = operands.concat(unknown);
    if (operands && this._findCommand(operands[0])) {
      return this._dispatchSubcommand(operands[0], operands.slice(1), unknown);
    }
    if (this._getHelpCommand() && operands[0] === this._getHelpCommand().name()) {
      return this._dispatchHelpCommand(operands[1]);
    }
    if (this._defaultCommandName) {
      this._outputHelpIfRequested(unknown);
      return this._dispatchSubcommand(
        this._defaultCommandName,
        operands,
        unknown
      );
    }
    if (this.commands.length && this.args.length === 0 && !this._actionHandler && !this._defaultCommandName) {
      this.help({ error: true });
    }
    this._outputHelpIfRequested(parsed.unknown);
    this._checkForMissingMandatoryOptions();
    this._checkForConflictingOptions();
    const checkForUnknownOptions = () => {
      if (parsed.unknown.length > 0) {
        this.unknownOption(parsed.unknown[0]);
      }
    };
    const commandEvent = `command:${this.name()}`;
    if (this._actionHandler) {
      checkForUnknownOptions();
      this._processArguments();
      let promiseChain;
      promiseChain = this._chainOrCallHooks(promiseChain, "preAction");
      promiseChain = this._chainOrCall(
        promiseChain,
        () => this._actionHandler(this.processedArgs)
      );
      if (this.parent) {
        promiseChain = this._chainOrCall(promiseChain, () => {
          this.parent.emit(commandEvent, operands, unknown);
        });
      }
      promiseChain = this._chainOrCallHooks(promiseChain, "postAction");
      return promiseChain;
    }
    if (this.parent?.listenerCount(commandEvent)) {
      checkForUnknownOptions();
      this._processArguments();
      this.parent.emit(commandEvent, operands, unknown);
    } else if (operands.length) {
      if (this._findCommand("*")) {
        return this._dispatchSubcommand("*", operands, unknown);
      }
      if (this.listenerCount("command:*")) {
        this.emit("command:*", operands, unknown);
      } else if (this.commands.length) {
        this.unknownCommand();
      } else {
        checkForUnknownOptions();
        this._processArguments();
      }
    } else if (this.commands.length) {
      checkForUnknownOptions();
      this.help({ error: true });
    } else {
      checkForUnknownOptions();
      this._processArguments();
    }
  }
  /**
   * Find matching command.
   *
   * @private
   * @return {Command | undefined}
   */
  _findCommand(name) {
    if (!name) return void 0;
    return this.commands.find(
      (cmd) => cmd._name === name || cmd._aliases.includes(name)
    );
  }
  /**
   * Return an option matching `arg` if any.
   *
   * @param {string} arg
   * @return {Option}
   * @package
   */
  _findOption(arg) {
    return this.options.find((option) => option.is(arg));
  }
  /**
   * Display an error message if a mandatory option does not have a value.
   * Called after checking for help flags in leaf subcommand.
   *
   * @private
   */
  _checkForMissingMandatoryOptions() {
    this._getCommandAndAncestors().forEach((cmd) => {
      cmd.options.forEach((anOption) => {
        if (anOption.mandatory && cmd.getOptionValue(anOption.attributeName()) === void 0) {
          cmd.missingMandatoryOptionValue(anOption);
        }
      });
    });
  }
  /**
   * Display an error message if conflicting options are used together in this.
   *
   * @private
   */
  _checkForConflictingLocalOptions() {
    const definedNonDefaultOptions = this.options.filter((option) => {
      const optionKey = option.attributeName();
      if (this.getOptionValue(optionKey) === void 0) {
        return false;
      }
      return this.getOptionValueSource(optionKey) !== "default";
    });
    const optionsWithConflicting = definedNonDefaultOptions.filter(
      (option) => option.conflictsWith.length > 0
    );
    optionsWithConflicting.forEach((option) => {
      const conflictingAndDefined = definedNonDefaultOptions.find(
        (defined) => option.conflictsWith.includes(defined.attributeName())
      );
      if (conflictingAndDefined) {
        this._conflictingOption(option, conflictingAndDefined);
      }
    });
  }
  /**
   * Display an error message if conflicting options are used together.
   * Called after checking for help flags in leaf subcommand.
   *
   * @private
   */
  _checkForConflictingOptions() {
    this._getCommandAndAncestors().forEach((cmd) => {
      cmd._checkForConflictingLocalOptions();
    });
  }
  /**
   * Parse options from `argv` removing known options,
   * and return argv split into operands and unknown arguments.
   *
   * Side effects: modifies command by storing options. Does not reset state if called again.
   *
   * Examples:
   *
   *     argv => operands, unknown
   *     --known kkk op => [op], []
   *     op --known kkk => [op], []
   *     sub --unknown uuu op => [sub], [--unknown uuu op]
   *     sub -- --unknown uuu op => [sub --unknown uuu op], []
   *
   * @param {string[]} args
   * @return {{operands: string[], unknown: string[]}}
   */
  parseOptions(args) {
    const operands = [];
    const unknown = [];
    let dest = operands;
    function maybeOption(arg) {
      return arg.length > 1 && arg[0] === "-";
    }
    const negativeNumberArg = (arg) => {
      if (!/^-(\d+|\d*\.\d+)([eE][+-]?\d+)?$/.test(arg)) return false;
      return !this._getCommandAndAncestors().some(
        (cmd) => cmd.options.map((opt) => opt.short).some((short) => /^-\d$/.test(short))
      );
    };
    let activeVariadicOption = null;
    let activeGroup = null;
    let i = 0;
    while (i < args.length || activeGroup) {
      const arg = activeGroup ?? args[i++];
      activeGroup = null;
      if (arg === "--") {
        if (dest === unknown) dest.push(arg);
        dest.push(...args.slice(i));
        break;
      }
      if (activeVariadicOption && (!maybeOption(arg) || negativeNumberArg(arg))) {
        this.emit(`option:${activeVariadicOption.name()}`, arg);
        continue;
      }
      activeVariadicOption = null;
      if (maybeOption(arg)) {
        const option = this._findOption(arg);
        if (option) {
          if (option.required) {
            const value = args[i++];
            if (value === void 0) this.optionMissingArgument(option);
            this.emit(`option:${option.name()}`, value);
          } else if (option.optional) {
            let value = null;
            if (i < args.length && (!maybeOption(args[i]) || negativeNumberArg(args[i]))) {
              value = args[i++];
            }
            this.emit(`option:${option.name()}`, value);
          } else {
            this.emit(`option:${option.name()}`);
          }
          activeVariadicOption = option.variadic ? option : null;
          continue;
        }
      }
      if (arg.length > 2 && arg[0] === "-" && arg[1] !== "-") {
        const option = this._findOption(`-${arg[1]}`);
        if (option) {
          if (option.required || option.optional && this._combineFlagAndOptionalValue) {
            this.emit(`option:${option.name()}`, arg.slice(2));
          } else {
            this.emit(`option:${option.name()}`);
            activeGroup = `-${arg.slice(2)}`;
          }
          continue;
        }
      }
      if (/^--[^=]+=/.test(arg)) {
        const index = arg.indexOf("=");
        const option = this._findOption(arg.slice(0, index));
        if (option && (option.required || option.optional)) {
          this.emit(`option:${option.name()}`, arg.slice(index + 1));
          continue;
        }
      }
      if (dest === operands && maybeOption(arg) && !(this.commands.length === 0 && negativeNumberArg(arg))) {
        dest = unknown;
      }
      if ((this._enablePositionalOptions || this._passThroughOptions) && operands.length === 0 && unknown.length === 0) {
        if (this._findCommand(arg)) {
          operands.push(arg);
          unknown.push(...args.slice(i));
          break;
        } else if (this._getHelpCommand() && arg === this._getHelpCommand().name()) {
          operands.push(arg, ...args.slice(i));
          break;
        } else if (this._defaultCommandName) {
          unknown.push(arg, ...args.slice(i));
          break;
        }
      }
      if (this._passThroughOptions) {
        dest.push(arg, ...args.slice(i));
        break;
      }
      dest.push(arg);
    }
    return { operands, unknown };
  }
  /**
   * Return an object containing local option values as key-value pairs.
   *
   * @return {object}
   */
  opts() {
    if (this._storeOptionsAsProperties) {
      const result = {};
      const len = this.options.length;
      for (let i = 0; i < len; i++) {
        const key = this.options[i].attributeName();
        result[key] = key === this._versionOptionName ? this._version : this[key];
      }
      return result;
    }
    return this._optionValues;
  }
  /**
   * Return an object containing merged local and global option values as key-value pairs.
   *
   * @return {object}
   */
  optsWithGlobals() {
    return this._getCommandAndAncestors().reduce(
      (combinedOptions, cmd) => Object.assign(combinedOptions, cmd.opts()),
      {}
    );
  }
  /**
   * Display error message and exit (or call exitOverride).
   *
   * @param {string} message
   * @param {object} [errorOptions]
   * @param {string} [errorOptions.code] - an id string representing the error
   * @param {number} [errorOptions.exitCode] - used with process.exit
   */
  error(message, errorOptions) {
    this._outputConfiguration.outputError(
      `${message}
`,
      this._outputConfiguration.writeErr
    );
    if (typeof this._showHelpAfterError === "string") {
      this._outputConfiguration.writeErr(`${this._showHelpAfterError}
`);
    } else if (this._showHelpAfterError) {
      this._outputConfiguration.writeErr("\n");
      this.outputHelp({ error: true });
    }
    const config = errorOptions || {};
    const exitCode = config.exitCode || 1;
    const code = config.code || "commander.error";
    this._exit(exitCode, code, message);
  }
  /**
   * Apply any option related environment variables, if option does
   * not have a value from cli or client code.
   *
   * @private
   */
  _parseOptionsEnv() {
    this.options.forEach((option) => {
      if (option.envVar && option.envVar in process2.env) {
        const optionKey = option.attributeName();
        if (this.getOptionValue(optionKey) === void 0 || ["default", "config", "env"].includes(
          this.getOptionValueSource(optionKey)
        )) {
          if (option.required || option.optional) {
            this.emit(`optionEnv:${option.name()}`, process2.env[option.envVar]);
          } else {
            this.emit(`optionEnv:${option.name()}`);
          }
        }
      }
    });
  }
  /**
   * Apply any implied option values, if option is undefined or default value.
   *
   * @private
   */
  _parseOptionsImplied() {
    const dualHelper = new DualOptions(this.options);
    const hasCustomOptionValue = (optionKey) => {
      return this.getOptionValue(optionKey) !== void 0 && !["default", "implied"].includes(this.getOptionValueSource(optionKey));
    };
    this.options.filter(
      (option) => option.implied !== void 0 && hasCustomOptionValue(option.attributeName()) && dualHelper.valueFromOption(
        this.getOptionValue(option.attributeName()),
        option
      )
    ).forEach((option) => {
      Object.keys(option.implied).filter((impliedKey) => !hasCustomOptionValue(impliedKey)).forEach((impliedKey) => {
        this.setOptionValueWithSource(
          impliedKey,
          option.implied[impliedKey],
          "implied"
        );
      });
    });
  }
  /**
   * Argument `name` is missing.
   *
   * @param {string} name
   * @private
   */
  missingArgument(name) {
    const message = `error: missing required argument '${name}'`;
    this.error(message, { code: "commander.missingArgument" });
  }
  /**
   * `Option` is missing an argument.
   *
   * @param {Option} option
   * @private
   */
  optionMissingArgument(option) {
    const message = `error: option '${option.flags}' argument missing`;
    this.error(message, { code: "commander.optionMissingArgument" });
  }
  /**
   * `Option` does not have a value, and is a mandatory option.
   *
   * @param {Option} option
   * @private
   */
  missingMandatoryOptionValue(option) {
    const message = `error: required option '${option.flags}' not specified`;
    this.error(message, { code: "commander.missingMandatoryOptionValue" });
  }
  /**
   * `Option` conflicts with another option.
   *
   * @param {Option} option
   * @param {Option} conflictingOption
   * @private
   */
  _conflictingOption(option, conflictingOption) {
    const findBestOptionFromValue = (option2) => {
      const optionKey = option2.attributeName();
      const optionValue = this.getOptionValue(optionKey);
      const negativeOption = this.options.find(
        (target2) => target2.negate && optionKey === target2.attributeName()
      );
      const positiveOption = this.options.find(
        (target2) => !target2.negate && optionKey === target2.attributeName()
      );
      if (negativeOption && (negativeOption.presetArg === void 0 && optionValue === false || negativeOption.presetArg !== void 0 && optionValue === negativeOption.presetArg)) {
        return negativeOption;
      }
      return positiveOption || option2;
    };
    const getErrorMessage = (option2) => {
      const bestOption = findBestOptionFromValue(option2);
      const optionKey = bestOption.attributeName();
      const source = this.getOptionValueSource(optionKey);
      if (source === "env") {
        return `environment variable '${bestOption.envVar}'`;
      }
      return `option '${bestOption.flags}'`;
    };
    const message = `error: ${getErrorMessage(option)} cannot be used with ${getErrorMessage(conflictingOption)}`;
    this.error(message, { code: "commander.conflictingOption" });
  }
  /**
   * Unknown option `flag`.
   *
   * @param {string} flag
   * @private
   */
  unknownOption(flag) {
    if (this._allowUnknownOption) return;
    let suggestion = "";
    if (flag.startsWith("--") && this._showSuggestionAfterError) {
      let candidateFlags = [];
      let command = this;
      do {
        const moreFlags = command.createHelp().visibleOptions(command).filter((option) => option.long).map((option) => option.long);
        candidateFlags = candidateFlags.concat(moreFlags);
        command = command.parent;
      } while (command && !command._enablePositionalOptions);
      suggestion = suggestSimilar(flag, candidateFlags);
    }
    const message = `error: unknown option '${flag}'${suggestion}`;
    this.error(message, { code: "commander.unknownOption" });
  }
  /**
   * Excess arguments, more than expected.
   *
   * @param {string[]} receivedArgs
   * @private
   */
  _excessArguments(receivedArgs) {
    if (this._allowExcessArguments) return;
    const expected = this.registeredArguments.length;
    const s = expected === 1 ? "" : "s";
    const received = receivedArgs.length;
    const forSubcommand = this.parent ? ` for '${this.name()}'` : "";
    const details = receivedArgs.join(", ");
    const message = `error: too many arguments${forSubcommand}. Expected ${expected} argument${s} but got ${received}: ${details}.`;
    this.error(message, { code: "commander.excessArguments" });
  }
  /**
   * Unknown command.
   *
   * @private
   */
  unknownCommand() {
    const unknownName = this.args[0];
    let suggestion = "";
    if (this._showSuggestionAfterError) {
      const candidateNames = [];
      this.createHelp().visibleCommands(this).forEach((command) => {
        candidateNames.push(command.name());
        if (command.alias()) candidateNames.push(command.alias());
      });
      suggestion = suggestSimilar(unknownName, candidateNames);
    }
    const message = `error: unknown command '${unknownName}'${suggestion}`;
    this.error(message, { code: "commander.unknownCommand" });
  }
  /**
   * Get or set the program version.
   *
   * This method auto-registers the "-V, --version" option which will print the version number.
   *
   * You can optionally supply the flags and description to override the defaults.
   *
   * @param {string} [str]
   * @param {string} [flags]
   * @param {string} [description]
   * @return {(this | string | undefined)} `this` command for chaining, or version string if no arguments
   */
  version(str, flags, description) {
    if (str === void 0) return this._version;
    this._version = str;
    flags = flags || "-V, --version";
    description = description || "output the version number";
    const versionOption = this.createOption(flags, description);
    this._versionOptionName = versionOption.attributeName();
    this._registerOption(versionOption);
    this.on("option:" + versionOption.name(), () => {
      this._outputConfiguration.writeOut(`${str}
`);
      this._exit(0, "commander.version", str);
    });
    return this;
  }
  /**
   * Set the description.
   *
   * @param {string} [str]
   * @param {object} [argsDescription]
   * @return {(string|Command)}
   */
  description(str, argsDescription) {
    if (str === void 0 && argsDescription === void 0)
      return this._description;
    this._description = str;
    if (argsDescription) {
      this._argsDescription = argsDescription;
    }
    return this;
  }
  /**
   * Set the summary. Used when listed as subcommand of parent.
   *
   * @param {string} [str]
   * @return {(string|Command)}
   */
  summary(str) {
    if (str === void 0) return this._summary;
    this._summary = str;
    return this;
  }
  /**
   * Set an alias for the command.
   *
   * You may call more than once to add multiple aliases. Only the first alias is shown in the auto-generated help.
   *
   * @param {string} [alias]
   * @return {(string|Command)}
   */
  alias(alias) {
    if (alias === void 0) return this._aliases[0];
    let command = this;
    if (this.commands.length !== 0 && this.commands[this.commands.length - 1]._executableHandler) {
      command = this.commands[this.commands.length - 1];
    }
    if (alias === command._name)
      throw new Error("Command alias can't be the same as its name");
    const matchingCommand = this.parent?._findCommand(alias);
    if (matchingCommand) {
      const existingCmd = [matchingCommand.name()].concat(matchingCommand.aliases()).join("|");
      throw new Error(
        `cannot add alias '${alias}' to command '${this.name()}' as already have command '${existingCmd}'`
      );
    }
    command._aliases.push(alias);
    return this;
  }
  /**
   * Set aliases for the command.
   *
   * Only the first alias is shown in the auto-generated help.
   *
   * @param {string[]} [aliases]
   * @return {(string[]|Command)}
   */
  aliases(aliases) {
    if (aliases === void 0) return this._aliases;
    aliases.forEach((alias) => this.alias(alias));
    return this;
  }
  /**
   * Set / get the command usage `str`.
   *
   * @param {string} [str]
   * @return {(string|Command)}
   */
  usage(str) {
    if (str === void 0) {
      if (this._usage) return this._usage;
      const args = this.registeredArguments.map((arg) => {
        return humanReadableArgName(arg);
      });
      return [].concat(
        this.options.length || this._helpOption !== null ? "[options]" : [],
        this.commands.length ? "[command]" : [],
        this.registeredArguments.length ? args : []
      ).join(" ");
    }
    this._usage = str;
    return this;
  }
  /**
   * Get or set the name of the command.
   *
   * @param {string} [str]
   * @return {(string|Command)}
   */
  name(str) {
    if (str === void 0) return this._name;
    this._name = str;
    return this;
  }
  /**
   * Set/get the help group heading for this subcommand in parent command's help.
   *
   * @param {string} [heading]
   * @return {Command | string}
   */
  helpGroup(heading) {
    if (heading === void 0) return this._helpGroupHeading ?? "";
    this._helpGroupHeading = heading;
    return this;
  }
  /**
   * Set/get the default help group heading for subcommands added to this command.
   * (This does not override a group set directly on the subcommand using .helpGroup().)
   *
   * @example
   * program.commandsGroup('Development Commands:');
   * program.command('watch')...
   * program.command('lint')...
   * ...
   *
   * @param {string} [heading]
   * @returns {Command | string}
   */
  commandsGroup(heading) {
    if (heading === void 0) return this._defaultCommandGroup ?? "";
    this._defaultCommandGroup = heading;
    return this;
  }
  /**
   * Set/get the default help group heading for options added to this command.
   * (This does not override a group set directly on the option using .helpGroup().)
   *
   * @example
   * program
   *   .optionsGroup('Development Options:')
   *   .option('-d, --debug', 'output extra debugging')
   *   .option('-p, --profile', 'output profiling information')
   *
   * @param {string} [heading]
   * @returns {Command | string}
   */
  optionsGroup(heading) {
    if (heading === void 0) return this._defaultOptionGroup ?? "";
    this._defaultOptionGroup = heading;
    return this;
  }
  /**
   * @param {Option} option
   * @private
   */
  _initOptionGroup(option) {
    if (this._defaultOptionGroup && !option.helpGroupHeading)
      option.helpGroup(this._defaultOptionGroup);
  }
  /**
   * @param {Command} cmd
   * @private
   */
  _initCommandGroup(cmd) {
    if (this._defaultCommandGroup && !cmd.helpGroup())
      cmd.helpGroup(this._defaultCommandGroup);
  }
  /**
   * Set the name of the command from script filename, such as process.argv[1],
   * or import.meta.filename.
   *
   * (Used internally and public although not documented in README.)
   *
   * @example
   * program.nameFromFilename(import.meta.filename);
   *
   * @param {string} filename
   * @return {Command}
   */
  nameFromFilename(filename) {
    this._name = path.basename(filename, path.extname(filename));
    return this;
  }
  /**
   * Get or set the directory for searching for executable subcommands of this command.
   *
   * @example
   * program.executableDir(import.meta.dirname);
   * // or
   * program.executableDir('subcommands');
   *
   * @param {string} [path]
   * @return {(string|null|Command)}
   */
  executableDir(path2) {
    if (path2 === void 0) return this._executableDir;
    this._executableDir = path2;
    return this;
  }
  /**
   * Return program help documentation.
   *
   * @param {{ error: boolean }} [contextOptions] - pass {error:true} to wrap for stderr instead of stdout
   * @return {string}
   */
  helpInformation(contextOptions) {
    const helper = this.createHelp();
    const context = this._getOutputContext(contextOptions);
    helper.prepareContext({
      error: context.error,
      helpWidth: context.helpWidth,
      outputHasColors: context.hasColors
    });
    const text = helper.formatHelp(this, helper);
    if (context.hasColors) return text;
    return this._outputConfiguration.stripColor(text);
  }
  /**
   * @typedef HelpContext
   * @type {object}
   * @property {boolean} error
   * @property {number} helpWidth
   * @property {boolean} hasColors
   * @property {function} write - includes stripColor if needed
   *
   * @returns {HelpContext}
   * @private
   */
  _getOutputContext(contextOptions) {
    contextOptions = contextOptions || {};
    const error = !!contextOptions.error;
    let baseWrite;
    let hasColors;
    let helpWidth;
    if (error) {
      baseWrite = (str) => this._outputConfiguration.writeErr(str);
      hasColors = this._outputConfiguration.getErrHasColors();
      helpWidth = this._outputConfiguration.getErrHelpWidth();
    } else {
      baseWrite = (str) => this._outputConfiguration.writeOut(str);
      hasColors = this._outputConfiguration.getOutHasColors();
      helpWidth = this._outputConfiguration.getOutHelpWidth();
    }
    const write = (str) => {
      if (!hasColors) str = this._outputConfiguration.stripColor(str);
      return baseWrite(str);
    };
    return { error, write, hasColors, helpWidth };
  }
  /**
   * Output help information for this command.
   *
   * Outputs built-in help, and custom text added using `.addHelpText()`.
   *
   * @param {{ error: boolean } | Function} [contextOptions] - pass {error:true} to write to stderr instead of stdout
   */
  outputHelp(contextOptions) {
    let deprecatedCallback;
    if (typeof contextOptions === "function") {
      deprecatedCallback = contextOptions;
      contextOptions = void 0;
    }
    const outputContext = this._getOutputContext(contextOptions);
    const eventContext = {
      error: outputContext.error,
      write: outputContext.write,
      command: this
    };
    this._getCommandAndAncestors().reverse().forEach((command) => command.emit("beforeAllHelp", eventContext));
    this.emit("beforeHelp", eventContext);
    let helpInformation = this.helpInformation({ error: outputContext.error });
    if (deprecatedCallback) {
      helpInformation = deprecatedCallback(helpInformation);
      if (typeof helpInformation !== "string" && !Buffer.isBuffer(helpInformation)) {
        throw new Error("outputHelp callback must return a string or a Buffer");
      }
    }
    outputContext.write(helpInformation);
    if (this._getHelpOption()?.long) {
      this.emit(this._getHelpOption().long);
    }
    this.emit("afterHelp", eventContext);
    this._getCommandAndAncestors().forEach(
      (command) => command.emit("afterAllHelp", eventContext)
    );
  }
  /**
   * You can pass in flags and a description to customise the built-in help option.
   * Pass in false to disable the built-in help option.
   *
   * @example
   * program.helpOption('-?, --help', 'show help'); // customise
   * program.helpOption(false); // disable
   *
   * @param {(string | boolean)} flags
   * @param {string} [description]
   * @return {Command} `this` command for chaining
   */
  helpOption(flags, description) {
    if (typeof flags === "boolean") {
      if (flags) {
        if (this._helpOption === null) this._helpOption = void 0;
        if (this._defaultOptionGroup) {
          this._initOptionGroup(this._getHelpOption());
        }
      } else {
        this._helpOption = null;
      }
      return this;
    }
    this._helpOption = this.createOption(
      flags ?? "-h, --help",
      description ?? "display help for command"
    );
    if (flags || description) this._initOptionGroup(this._helpOption);
    return this;
  }
  /**
   * Lazy create help option.
   * Returns null if has been disabled with .helpOption(false).
   *
   * @returns {(Option | null)} the help option
   * @package
   */
  _getHelpOption() {
    if (this._helpOption === void 0) {
      this.helpOption(void 0, void 0);
    }
    return this._helpOption;
  }
  /**
   * Supply your own option to use for the built-in help option.
   * This is an alternative to using helpOption() to customise the flags and description etc.
   *
   * @param {Option} option
   * @return {Command} `this` command for chaining
   */
  addHelpOption(option) {
    this._helpOption = option;
    this._initOptionGroup(option);
    return this;
  }
  /**
   * Output help information and exit.
   *
   * Outputs built-in help, and custom text added using `.addHelpText()`.
   *
   * @param {{ error: boolean }} [contextOptions] - pass {error:true} to write to stderr instead of stdout
   */
  help(contextOptions) {
    this.outputHelp(contextOptions);
    let exitCode = Number(process2.exitCode ?? 0);
    if (exitCode === 0 && contextOptions && typeof contextOptions !== "function" && contextOptions.error) {
      exitCode = 1;
    }
    this._exit(exitCode, "commander.help", "(outputHelp)");
  }
  /**
   * // Do a little typing to coordinate emit and listener for the help text events.
   * @typedef HelpTextEventContext
   * @type {object}
   * @property {boolean} error
   * @property {Command} command
   * @property {function} write
   */
  /**
   * Add additional text to be displayed with the built-in help.
   *
   * Position is 'before' or 'after' to affect just this command,
   * and 'beforeAll' or 'afterAll' to affect this command and all its subcommands.
   *
   * @param {string} position - before or after built-in help
   * @param {(string | Function)} text - string to add, or a function returning a string
   * @return {Command} `this` command for chaining
   */
  addHelpText(position, text) {
    const allowedValues = ["beforeAll", "before", "after", "afterAll"];
    if (!allowedValues.includes(position)) {
      throw new Error(`Unexpected value for position to addHelpText.
Expecting one of '${allowedValues.join("', '")}'`);
    }
    const helpEvent = `${position}Help`;
    this.on(helpEvent, (context) => {
      let helpStr;
      if (typeof text === "function") {
        helpStr = text({ error: context.error, command: context.command });
      } else {
        helpStr = text;
      }
      if (helpStr) {
        context.write(`${helpStr}
`);
      }
    });
    return this;
  }
  /**
   * Output help information if help flags specified
   *
   * @param {Array} args - array of options to search for help flags
   * @private
   */
  _outputHelpIfRequested(args) {
    const helpOption = this._getHelpOption();
    const helpRequested = helpOption && args.find((arg) => helpOption.is(arg));
    if (helpRequested) {
      this.outputHelp();
      this._exit(0, "commander.helpDisplayed", "(outputHelp)");
    }
  }
};
function incrementNodeInspectorPort(args) {
  return args.map((arg) => {
    if (!arg.startsWith("--inspect")) {
      return arg;
    }
    let debugOption;
    let debugHost = "127.0.0.1";
    let debugPort = "9229";
    let match;
    if ((match = arg.match(/^(--inspect(-brk|-wait)?)$/)) !== null) {
      debugOption = match[1];
    } else if ((match = arg.match(
      /^(--inspect(-brk|-port|-wait)?)=(\[[^\]]+\]|[^:]+)$/
    )) !== null) {
      debugOption = match[1];
      if (/^\d+$/.test(match[3])) {
        debugPort = match[3];
      } else {
        debugHost = match[3];
      }
    } else if ((match = arg.match(
      /^(--inspect(-brk|-port|-wait)?)=(\[[^\]]+\]|[^:]+):(\d+)$/
    )) !== null) {
      debugOption = match[1];
      debugHost = match[3];
      debugPort = match[4];
    }
    if (debugOption && debugPort !== "0") {
      return `${debugOption}=${debugHost}:${parseInt(debugPort) + 1}`;
    }
    return arg;
  });
}
function useColor() {
  if (process2.env.NO_COLOR || process2.env.FORCE_COLOR === "0" || process2.env.FORCE_COLOR === "false")
    return false;
  if (process2.env.FORCE_COLOR || process2.env.CLICOLOR_FORCE !== void 0)
    return true;
  return void 0;
}

// node_modules/commander/index.js
var program = new Command();

// src/cli.ts
var import_picocolors9 = __toESM(require_picocolors(), 1);

// src/core/adapter-registry.ts
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
var bundled = import.meta.url.endsWith(".mjs");
var builtinDir = fileURLToPath(new URL(bundled ? "./adapters/" : "../adapters/", import.meta.url));
var AdapterRegistry = class {
  files = /* @__PURE__ */ new Map();
  constructor(metaDir) {
    if (metaDir) this.scan(join(metaDir, "adapters"), "workspace");
    this.scan(builtinDir, "builtin");
  }
  scan(dir, source) {
    if (!existsSync(dir)) return;
    const files = readdirSync(dir, { withFileTypes: true });
    const extensions = source === "workspace" ? [".local.mjs", ".local.js", ".mjs", ".js"] : [bundled ? ".mjs" : ".js"];
    for (const entry of files) {
      if (!entry.isFile() && !entry.isSymbolicLink()) continue;
      if (source === "builtin" && entry.name === "index.js") continue;
      const priority = extensions.findIndex((ext) => entry.name.endsWith(ext));
      if (priority < 0) continue;
      const name = entry.name.slice(0, -extensions[priority].length);
      if (!name || name.startsWith(".")) continue;
      const previous = this.files.get(name);
      if (previous && (previous.source !== source || previous.priority <= priority)) continue;
      this.files.set(name, { source, file: join(dir, entry.name), priority });
    }
  }
  get names() {
    return [...this.files.keys()].sort();
  }
  // Only import the selected file. A broken override must never silently change launch behavior.
  async load(name) {
    const entry = this.files.get(name);
    if (!entry) {
      throw new Error(`Unsupported CLI "${name}". Available adapters: ${this.names.join(", ") || "(none)"}.`);
    }
    try {
      const { default: adapter } = await import(pathToFileURL(entry.file).href);
      if (adapter?.name !== name) throw new Error(`expected a default export with name "${name}"`);
      if (typeof adapter.binary !== "string" || !adapter.binary.trim()) throw new Error("expected a binary name");
      if (!Array.isArray(adapter.capabilities) || !adapter.capabilities.every((c) => typeof c === "string")) {
        throw new Error("expected capabilities: string[]");
      }
      if (typeof adapter.build !== "function") throw new Error("expected a build function");
      if (adapter.probe !== void 0 && typeof adapter.probe !== "function") throw new Error("expected a probe function");
      return { adapter, source: entry.source };
    } catch (err) {
      throw new Error(`Cannot load adapter ${entry.file}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
};

// src/core/paths.ts
import { existsSync as existsSync2, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join as join2, relative, resolve } from "node:path";
import { fileURLToPath as fileURLToPath2 } from "node:url";
var MODULE_DIR = dirname(fileURLToPath2(import.meta.url));
function isDir(p2) {
  return existsSync2(p2) && statSync(p2).isDirectory();
}
function resolveAssetsRoot() {
  const siblingAssets = resolve(MODULE_DIR, "assets");
  if (isDir(siblingAssets)) {
    return { packageRoot: MODULE_DIR, assetsDir: siblingAssets };
  }
  const repoRoot = resolve(MODULE_DIR, "..", "..");
  return { packageRoot: repoRoot, assetsDir: resolve(repoRoot, "assets") };
}
var RESOLVED_PACKAGE = resolveAssetsRoot();
var PACKAGE_ROOT = RESOLVED_PACKAGE.packageRoot;
var ASSETS_DIR = RESOLVED_PACKAGE.assetsDir;
var HERDR_BOTS_DIR_NAME = ".herdr-bots";
function expandTilde(inputPath) {
  if (inputPath === "~") return homedir();
  if (inputPath.startsWith("~/") || inputPath.startsWith("~\\")) {
    return join2(homedir(), inputPath.slice(2));
  }
  return inputPath;
}
function normalizeHomePath(inputPath) {
  const abs = resolve(expandTilde(inputPath));
  if (basename(abs) === HERDR_BOTS_DIR_NAME) {
    return dirname(abs);
  }
  return abs;
}
function isBotsHomeCandidate(dir) {
  return isDir(join2(dir, HERDR_BOTS_DIR_NAME));
}
function canonicalOrResolve(targetPath) {
  const abs = resolve(targetPath);
  try {
    return realpathSync(abs);
  } catch {
    return abs;
  }
}
function isSamePath(a, b3) {
  return canonicalOrResolve(a) === canonicalOrResolve(b3);
}
function isPersonalWorkspace(home) {
  return isSamePath(home, homedir());
}
function personalWorkspaceMetaDir() {
  return resolve(homedir(), HERDR_BOTS_DIR_NAME);
}
function isInsidePath(targetPath, baseDir) {
  const rel = relative(canonicalOrResolve(baseDir), canonicalOrResolve(targetPath));
  return rel === "" || !rel.startsWith("..") && !isAbsolute(rel);
}
function findAncestorBotsHome(startDir) {
  const start = resolve(startDir);
  let current = start;
  const personalMeta = personalWorkspaceMetaDir();
  while (true) {
    if (isBotsHomeCandidate(current)) {
      if (!isPersonalWorkspace(current) || isInsidePath(start, personalMeta)) {
        return current;
      }
    }
    const parent = dirname(current);
    if (parent === current) {
      return null;
    }
    current = parent;
  }
}
function findHomeDir({
  homeDir = null,
  callerCwd = process.cwd()
} = {}) {
  if (homeDir) {
    return { home: normalizeHomePath(homeDir), resolvedBy: "explicit" };
  }
  if (process.env.HERDR_BOTS_HOME && process.env.HERDR_BOTS_HOME.trim()) {
    return { home: normalizeHomePath(process.env.HERDR_BOTS_HOME.trim()), resolvedBy: "env" };
  }
  const ancestor = findAncestorBotsHome(callerCwd);
  if (ancestor) {
    return { home: ancestor, resolvedBy: "ancestor" };
  }
  return null;
}
function resolveHomeDir(options = {}) {
  const found = findHomeDir(options);
  if (found) return found;
  throw new Error(
    `No ${HERDR_BOTS_DIR_NAME}/ workspace found from "${resolve(options.callerCwd ?? process.cwd())}".
Run from inside a workspace initialized with "bots setup", pass "--home <dir>", use "-g/--global" for the personal workspace, or set $HERDR_BOTS_HOME.`
  );
}
function resolveBotsPaths(options) {
  const opts = typeof options === "string" ? { homeDir: options } : options ?? {};
  const { home, resolvedBy } = resolveHomeDir(opts);
  const metaDir = resolve(home, HERDR_BOTS_DIR_NAME);
  return {
    packageRoot: PACKAGE_ROOT,
    root: home,
    home,
    resolvedBy,
    metaDir,
    gitignoreFile: resolve(metaDir, ".gitignore"),
    botsDir: resolve(metaDir, "bots"),
    localBotsDir: resolve(metaDir, "bots.local"),
    repoDocsDir: resolve(metaDir, "repos"),
    peersFile: resolve(metaDir, "peers.jsonc"),
    localConfigFile: resolve(metaDir, "config.local.jsonc"),
    runtimeDir: resolve(metaDir, "runtime"),
    runtimeBinDir: resolve(metaDir, "runtime", "bin"),
    sessionsDir: resolve(metaDir, "runtime", "sessions"),
    composedDir: resolve(metaDir, "runtime", "composed"),
    botsCliSkillDir: resolve(ASSETS_DIR, "bots-cli"),
    templatesDir: resolve(ASSETS_DIR, "templates")
  };
}

// src/commands/shared.ts
import { readFileSync } from "node:fs";
import { homedir as homedir2 } from "node:os";
import { join as join3 } from "node:path";
function makeHomeOpts(explicitHome, global = false) {
  if (explicitHome !== void 0 && global) {
    throw new Error("Choose either --home or --global.");
  }
  return {
    homeDir: global ? join3(homedir2(), HERDR_BOTS_DIR_NAME) : explicitHome ?? null,
    callerCwd: process.cwd()
  };
}
function workspaceHomeOpts(opts) {
  return makeHomeOpts(opts.home, Boolean(opts.global));
}
function addWorkspaceOption(command, description = "Explicit workspace directory") {
  return command.option("--home <dir>", description).option("-g, --global", "Use the personal workspace ~/.herdr-bots/");
}
function parseFallbackOption(raw) {
  if (raw === void 0 || raw === false) return null;
  if (raw === true) return 0;
  const idx = Number(raw);
  if (!Number.isInteger(idx) || idx < 0) {
    throw new Error(`Invalid --fallback index "${raw}": expected a non-negative integer.`);
  }
  return idx;
}
function readContentInput(explicitContent) {
  if (explicitContent !== void 0) return explicitContent;
  if (process.stdin.isTTY) {
    throw new Error("Missing content: pass --content <text> or pipe content via stdin.");
  }
  return readFileSync(0, "utf8");
}

// src/commands/adapters.ts
function registerAdaptersCommand(program2) {
  program2.command("adapters").description("List available CLI adapters and their capabilities").option("--home <dir>", "Explicit workspace directory").option("-g, --global", "Use the personal workspace ~/.herdr-bots/").option("--json", "Output JSON", false).action(async (opts) => {
    const workspace = findHomeDir(workspaceHomeOpts(opts));
    const registry = new AdapterRegistry(workspace ? resolveBotsPaths(workspace.home).metaDir : void 0);
    const rows = [];
    for (const name of registry.names) {
      try {
        const { adapter, source } = await registry.load(name);
        rows.push({ name, binary: adapter.binary, source, capabilities: adapter.capabilities });
      } catch (err) {
        rows.push({ name, error: err instanceof Error ? err.message : String(err) });
        process.exitCode = 1;
      }
    }
    if (opts.json) {
      console.log(JSON.stringify(rows, null, 2));
      return;
    }
    for (const row of rows) {
      if ("error" in row) console.error(`${row.name}: ${row.error}`);
      else console.log(`${row.name} (${row.source})  ${row.binary}  ${row.capabilities.join(", ")}`);
    }
  });
}

// src/commands/ask.ts
import { existsSync as existsSync8, readFileSync as readFileSync8 } from "node:fs";
import { dirname as dirname6, resolve as resolve7 } from "node:path";

// src/core/board.ts
import { randomBytes } from "node:crypto";
import { spawn, spawnSync as spawnSync2 } from "node:child_process";
import {
  chmodSync,
  existsSync as existsSync5,
  mkdirSync as mkdirSync2,
  readdirSync as readdirSync3,
  readFileSync as readFileSync5,
  realpathSync as realpathSync3,
  renameSync,
  rmSync,
  statSync as statSync3,
  writeFileSync as writeFileSync2
} from "node:fs";
import { dirname as dirname5, join as join5, relative as relative3, resolve as resolve5, sep } from "node:path";

// src/core/board-address.ts
import { networkInterfaces } from "node:os";
var DEFAULT_BOARD_HOST = "127.0.0.1";
var DEFAULT_BOARD_PORT = 4317;
var DEFAULT_BOARD_IDLE_GRACE_MS = 3e4;
var hostPattern = /^[^\s\x00-\x1f\x7f]+$/u;
var interfaceName = /^[^\s\x00-\x1f\x7f]+$/u;
var invalidHostReason = "expected a non-empty host or iface:<name>";
var invalidPortReason = "expected an integer from 0 to 65535";
var invalidPublicUrlReason = "expected an http(s) URL or null";
function normalizeBoardHost(value) {
  if (typeof value !== "string" || !hostPattern.test(value) || value.startsWith("iface:") && value.length === "iface:".length) {
    throw new Error(invalidHostReason);
  }
  return value;
}
function normalizeBoardPort(value) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 65535) {
    throw new Error(invalidPortReason);
  }
  return value;
}
function normalizeBoardPublicUrl(value) {
  if (value === null) return null;
  if (typeof value !== "string" || !/^[hH][tT][tT][pP][sS]?:\/\//.test(value) || /[\s\x00-\x1f\x7f]/.test(value)) {
    throw new Error(invalidPublicUrlReason);
  }
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(invalidPublicUrlReason);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw new Error(invalidPublicUrlReason);
  return value.replace(/\/+$/, "");
}
function readBoardHost(value, label) {
  try {
    return normalizeBoardHost(value);
  } catch (error) {
    throw new Error(`Invalid ${label} "${String(value)}": ${error instanceof Error ? error.message : String(error)}`);
  }
}
function readBoardPort(value, label, raw = String(value)) {
  try {
    return normalizeBoardPort(value);
  } catch (error) {
    throw new Error(`Invalid ${label} "${raw}": ${error instanceof Error ? error.message : String(error)}`);
  }
}
function readBoardPublicUrl(value, label) {
  let normalized;
  try {
    normalized = normalizeBoardPublicUrl(value);
  } catch (error) {
    throw new Error(`Invalid ${label} "${String(value)}": ${error instanceof Error ? error.message : String(error)}`);
  }
  if (normalized === null) throw new Error(`Invalid ${label} "${String(value)}": ${invalidPublicUrlReason}`);
  return normalized;
}
function boardIdleGraceMs(env = process.env) {
  const raw = env.BOTS_BOARD_IDLE_GRACE_MS;
  if (raw === void 0 || raw.trim() === "") return DEFAULT_BOARD_IDLE_GRACE_MS;
  const value = raw.trim();
  if (!/^\d+$/.test(value)) {
    throw new Error(`Invalid BOTS_BOARD_IDLE_GRACE_MS "${raw}": expected a non-negative integer.`);
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    throw new Error(`Invalid BOTS_BOARD_IDLE_GRACE_MS "${raw}": expected a non-negative integer.`);
  }
  return parsed;
}
function interfaceMap(source) {
  return typeof source === "function" ? source() : source;
}
function resolveBoardHost(host, interfaces = networkInterfaces) {
  const value = host.trim();
  if (!value.startsWith("iface:")) return value;
  const name = value.slice("iface:".length);
  const available = interfaceMap(interfaces);
  const names2 = Object.keys(available).sort();
  const entries = name && interfaceName.test(name) && Object.hasOwn(available, name) ? available[name] : void 0;
  if (!entries) {
    throw new Error(
      `Board host interface "${name}" was not found. Available interfaces: ${names2.length ? names2.join(", ") : "(none)"}.`
    );
  }
  const ipv4 = entries.filter(
    (entry) => typeof entry.address === "string" && entry.address.length > 0 && (entry.family === "IPv4" || entry.family === 4)
  );
  const chosen = ipv4.find((entry) => !entry.internal) ?? ipv4[0];
  if (!chosen?.address) {
    throw new Error(
      `Board host interface "${name}" has no IPv4 address. Available interfaces: ${names2.length ? names2.join(", ") : "(none)"}.`
    );
  }
  return chosen.address;
}

// src/core/local-config.ts
import { existsSync as existsSync4, readFileSync as readFileSync4 } from "node:fs";
import { dirname as dirname4, resolve as resolve4 } from "node:path";

// node_modules/jsonc-parser/lib/esm/impl/scanner.js
function createScanner(text, ignoreTrivia = false) {
  const len = text.length;
  let pos = 0, value = "", tokenOffset = 0, token = 16, lineNumber = 0, lineStartOffset = 0, tokenLineStartOffset = 0, prevTokenLineStartOffset = 0, scanError = 0;
  function scanHexDigits(count, exact) {
    let digits = 0;
    let value2 = 0;
    while (digits < count || !exact) {
      let ch = text.charCodeAt(pos);
      if (ch >= 48 && ch <= 57) {
        value2 = value2 * 16 + ch - 48;
      } else if (ch >= 65 && ch <= 70) {
        value2 = value2 * 16 + ch - 65 + 10;
      } else if (ch >= 97 && ch <= 102) {
        value2 = value2 * 16 + ch - 97 + 10;
      } else {
        break;
      }
      pos++;
      digits++;
    }
    if (digits < count) {
      value2 = -1;
    }
    return value2;
  }
  function setPosition(newPosition) {
    pos = newPosition;
    value = "";
    tokenOffset = 0;
    token = 16;
    scanError = 0;
  }
  function scanNumber() {
    let start = pos;
    if (text.charCodeAt(pos) === 48) {
      pos++;
    } else {
      pos++;
      while (pos < text.length && isDigit(text.charCodeAt(pos))) {
        pos++;
      }
    }
    if (pos < text.length && text.charCodeAt(pos) === 46) {
      pos++;
      if (pos < text.length && isDigit(text.charCodeAt(pos))) {
        pos++;
        while (pos < text.length && isDigit(text.charCodeAt(pos))) {
          pos++;
        }
      } else {
        scanError = 3;
        return text.substring(start, pos);
      }
    }
    let end = pos;
    if (pos < text.length && (text.charCodeAt(pos) === 69 || text.charCodeAt(pos) === 101)) {
      pos++;
      if (pos < text.length && text.charCodeAt(pos) === 43 || text.charCodeAt(pos) === 45) {
        pos++;
      }
      if (pos < text.length && isDigit(text.charCodeAt(pos))) {
        pos++;
        while (pos < text.length && isDigit(text.charCodeAt(pos))) {
          pos++;
        }
        end = pos;
      } else {
        scanError = 3;
      }
    }
    return text.substring(start, end);
  }
  function scanString() {
    let result = "", start = pos;
    while (true) {
      if (pos >= len) {
        result += text.substring(start, pos);
        scanError = 2;
        break;
      }
      const ch = text.charCodeAt(pos);
      if (ch === 34) {
        result += text.substring(start, pos);
        pos++;
        break;
      }
      if (ch === 92) {
        result += text.substring(start, pos);
        pos++;
        if (pos >= len) {
          scanError = 2;
          break;
        }
        const ch2 = text.charCodeAt(pos++);
        switch (ch2) {
          case 34:
            result += '"';
            break;
          case 92:
            result += "\\";
            break;
          case 47:
            result += "/";
            break;
          case 98:
            result += "\b";
            break;
          case 102:
            result += "\f";
            break;
          case 110:
            result += "\n";
            break;
          case 114:
            result += "\r";
            break;
          case 116:
            result += "	";
            break;
          case 117:
            const ch3 = scanHexDigits(4, true);
            if (ch3 >= 0) {
              result += String.fromCharCode(ch3);
            } else {
              scanError = 4;
            }
            break;
          default:
            scanError = 5;
        }
        start = pos;
        continue;
      }
      if (ch >= 0 && ch <= 31) {
        if (isLineBreak(ch)) {
          result += text.substring(start, pos);
          scanError = 2;
          break;
        } else {
          scanError = 6;
        }
      }
      pos++;
    }
    return result;
  }
  function scanNext() {
    value = "";
    scanError = 0;
    tokenOffset = pos;
    lineStartOffset = lineNumber;
    prevTokenLineStartOffset = tokenLineStartOffset;
    if (pos >= len) {
      tokenOffset = len;
      return token = 17;
    }
    let code = text.charCodeAt(pos);
    if (isWhiteSpace(code)) {
      do {
        pos++;
        value += String.fromCharCode(code);
        code = text.charCodeAt(pos);
      } while (isWhiteSpace(code));
      return token = 15;
    }
    if (isLineBreak(code)) {
      pos++;
      value += String.fromCharCode(code);
      if (code === 13 && text.charCodeAt(pos) === 10) {
        pos++;
        value += "\n";
      }
      lineNumber++;
      tokenLineStartOffset = pos;
      return token = 14;
    }
    switch (code) {
      // tokens: []{}:,
      case 123:
        pos++;
        return token = 1;
      case 125:
        pos++;
        return token = 2;
      case 91:
        pos++;
        return token = 3;
      case 93:
        pos++;
        return token = 4;
      case 58:
        pos++;
        return token = 6;
      case 44:
        pos++;
        return token = 5;
      // strings
      case 34:
        pos++;
        value = scanString();
        return token = 10;
      // comments
      case 47:
        const start = pos - 1;
        if (text.charCodeAt(pos + 1) === 47) {
          pos += 2;
          while (pos < len) {
            if (isLineBreak(text.charCodeAt(pos))) {
              break;
            }
            pos++;
          }
          value = text.substring(start, pos);
          return token = 12;
        }
        if (text.charCodeAt(pos + 1) === 42) {
          pos += 2;
          const safeLength = len - 1;
          let commentClosed = false;
          while (pos < safeLength) {
            const ch = text.charCodeAt(pos);
            if (ch === 42 && text.charCodeAt(pos + 1) === 47) {
              pos += 2;
              commentClosed = true;
              break;
            }
            pos++;
            if (isLineBreak(ch)) {
              if (ch === 13 && text.charCodeAt(pos) === 10) {
                pos++;
              }
              lineNumber++;
              tokenLineStartOffset = pos;
            }
          }
          if (!commentClosed) {
            pos++;
            scanError = 1;
          }
          value = text.substring(start, pos);
          return token = 13;
        }
        value += String.fromCharCode(code);
        pos++;
        return token = 16;
      // numbers
      case 45:
        value += String.fromCharCode(code);
        pos++;
        if (pos === len || !isDigit(text.charCodeAt(pos))) {
          return token = 16;
        }
      // found a minus, followed by a number so
      // we fall through to proceed with scanning
      // numbers
      case 48:
      case 49:
      case 50:
      case 51:
      case 52:
      case 53:
      case 54:
      case 55:
      case 56:
      case 57:
        value += scanNumber();
        return token = 11;
      // literals and unknown symbols
      default:
        while (pos < len && isUnknownContentCharacter(code)) {
          pos++;
          code = text.charCodeAt(pos);
        }
        if (tokenOffset !== pos) {
          value = text.substring(tokenOffset, pos);
          switch (value) {
            case "true":
              return token = 8;
            case "false":
              return token = 9;
            case "null":
              return token = 7;
          }
          return token = 16;
        }
        value += String.fromCharCode(code);
        pos++;
        return token = 16;
    }
  }
  function isUnknownContentCharacter(code) {
    if (isWhiteSpace(code) || isLineBreak(code)) {
      return false;
    }
    switch (code) {
      case 125:
      case 93:
      case 123:
      case 91:
      case 34:
      case 58:
      case 44:
      case 47:
        return false;
    }
    return true;
  }
  function scanNextNonTrivia() {
    let result;
    do {
      result = scanNext();
    } while (result >= 12 && result <= 15);
    return result;
  }
  return {
    setPosition,
    getPosition: () => pos,
    scan: ignoreTrivia ? scanNextNonTrivia : scanNext,
    getToken: () => token,
    getTokenValue: () => value,
    getTokenOffset: () => tokenOffset,
    getTokenLength: () => pos - tokenOffset,
    getTokenStartLine: () => lineStartOffset,
    getTokenStartCharacter: () => tokenOffset - prevTokenLineStartOffset,
    getTokenError: () => scanError
  };
}
function isWhiteSpace(ch) {
  return ch === 32 || ch === 9;
}
function isLineBreak(ch) {
  return ch === 10 || ch === 13;
}
function isDigit(ch) {
  return ch >= 48 && ch <= 57;
}
var CharacterCodes;
(function(CharacterCodes2) {
  CharacterCodes2[CharacterCodes2["lineFeed"] = 10] = "lineFeed";
  CharacterCodes2[CharacterCodes2["carriageReturn"] = 13] = "carriageReturn";
  CharacterCodes2[CharacterCodes2["space"] = 32] = "space";
  CharacterCodes2[CharacterCodes2["_0"] = 48] = "_0";
  CharacterCodes2[CharacterCodes2["_1"] = 49] = "_1";
  CharacterCodes2[CharacterCodes2["_2"] = 50] = "_2";
  CharacterCodes2[CharacterCodes2["_3"] = 51] = "_3";
  CharacterCodes2[CharacterCodes2["_4"] = 52] = "_4";
  CharacterCodes2[CharacterCodes2["_5"] = 53] = "_5";
  CharacterCodes2[CharacterCodes2["_6"] = 54] = "_6";
  CharacterCodes2[CharacterCodes2["_7"] = 55] = "_7";
  CharacterCodes2[CharacterCodes2["_8"] = 56] = "_8";
  CharacterCodes2[CharacterCodes2["_9"] = 57] = "_9";
  CharacterCodes2[CharacterCodes2["a"] = 97] = "a";
  CharacterCodes2[CharacterCodes2["b"] = 98] = "b";
  CharacterCodes2[CharacterCodes2["c"] = 99] = "c";
  CharacterCodes2[CharacterCodes2["d"] = 100] = "d";
  CharacterCodes2[CharacterCodes2["e"] = 101] = "e";
  CharacterCodes2[CharacterCodes2["f"] = 102] = "f";
  CharacterCodes2[CharacterCodes2["g"] = 103] = "g";
  CharacterCodes2[CharacterCodes2["h"] = 104] = "h";
  CharacterCodes2[CharacterCodes2["i"] = 105] = "i";
  CharacterCodes2[CharacterCodes2["j"] = 106] = "j";
  CharacterCodes2[CharacterCodes2["k"] = 107] = "k";
  CharacterCodes2[CharacterCodes2["l"] = 108] = "l";
  CharacterCodes2[CharacterCodes2["m"] = 109] = "m";
  CharacterCodes2[CharacterCodes2["n"] = 110] = "n";
  CharacterCodes2[CharacterCodes2["o"] = 111] = "o";
  CharacterCodes2[CharacterCodes2["p"] = 112] = "p";
  CharacterCodes2[CharacterCodes2["q"] = 113] = "q";
  CharacterCodes2[CharacterCodes2["r"] = 114] = "r";
  CharacterCodes2[CharacterCodes2["s"] = 115] = "s";
  CharacterCodes2[CharacterCodes2["t"] = 116] = "t";
  CharacterCodes2[CharacterCodes2["u"] = 117] = "u";
  CharacterCodes2[CharacterCodes2["v"] = 118] = "v";
  CharacterCodes2[CharacterCodes2["w"] = 119] = "w";
  CharacterCodes2[CharacterCodes2["x"] = 120] = "x";
  CharacterCodes2[CharacterCodes2["y"] = 121] = "y";
  CharacterCodes2[CharacterCodes2["z"] = 122] = "z";
  CharacterCodes2[CharacterCodes2["A"] = 65] = "A";
  CharacterCodes2[CharacterCodes2["B"] = 66] = "B";
  CharacterCodes2[CharacterCodes2["C"] = 67] = "C";
  CharacterCodes2[CharacterCodes2["D"] = 68] = "D";
  CharacterCodes2[CharacterCodes2["E"] = 69] = "E";
  CharacterCodes2[CharacterCodes2["F"] = 70] = "F";
  CharacterCodes2[CharacterCodes2["G"] = 71] = "G";
  CharacterCodes2[CharacterCodes2["H"] = 72] = "H";
  CharacterCodes2[CharacterCodes2["I"] = 73] = "I";
  CharacterCodes2[CharacterCodes2["J"] = 74] = "J";
  CharacterCodes2[CharacterCodes2["K"] = 75] = "K";
  CharacterCodes2[CharacterCodes2["L"] = 76] = "L";
  CharacterCodes2[CharacterCodes2["M"] = 77] = "M";
  CharacterCodes2[CharacterCodes2["N"] = 78] = "N";
  CharacterCodes2[CharacterCodes2["O"] = 79] = "O";
  CharacterCodes2[CharacterCodes2["P"] = 80] = "P";
  CharacterCodes2[CharacterCodes2["Q"] = 81] = "Q";
  CharacterCodes2[CharacterCodes2["R"] = 82] = "R";
  CharacterCodes2[CharacterCodes2["S"] = 83] = "S";
  CharacterCodes2[CharacterCodes2["T"] = 84] = "T";
  CharacterCodes2[CharacterCodes2["U"] = 85] = "U";
  CharacterCodes2[CharacterCodes2["V"] = 86] = "V";
  CharacterCodes2[CharacterCodes2["W"] = 87] = "W";
  CharacterCodes2[CharacterCodes2["X"] = 88] = "X";
  CharacterCodes2[CharacterCodes2["Y"] = 89] = "Y";
  CharacterCodes2[CharacterCodes2["Z"] = 90] = "Z";
  CharacterCodes2[CharacterCodes2["asterisk"] = 42] = "asterisk";
  CharacterCodes2[CharacterCodes2["backslash"] = 92] = "backslash";
  CharacterCodes2[CharacterCodes2["closeBrace"] = 125] = "closeBrace";
  CharacterCodes2[CharacterCodes2["closeBracket"] = 93] = "closeBracket";
  CharacterCodes2[CharacterCodes2["colon"] = 58] = "colon";
  CharacterCodes2[CharacterCodes2["comma"] = 44] = "comma";
  CharacterCodes2[CharacterCodes2["dot"] = 46] = "dot";
  CharacterCodes2[CharacterCodes2["doubleQuote"] = 34] = "doubleQuote";
  CharacterCodes2[CharacterCodes2["minus"] = 45] = "minus";
  CharacterCodes2[CharacterCodes2["openBrace"] = 123] = "openBrace";
  CharacterCodes2[CharacterCodes2["openBracket"] = 91] = "openBracket";
  CharacterCodes2[CharacterCodes2["plus"] = 43] = "plus";
  CharacterCodes2[CharacterCodes2["slash"] = 47] = "slash";
  CharacterCodes2[CharacterCodes2["formFeed"] = 12] = "formFeed";
  CharacterCodes2[CharacterCodes2["tab"] = 9] = "tab";
})(CharacterCodes || (CharacterCodes = {}));

// node_modules/jsonc-parser/lib/esm/impl/string-intern.js
var cachedSpaces = new Array(20).fill(0).map((_3, index) => {
  return " ".repeat(index);
});
var maxCachedValues = 200;
var cachedBreakLinesWithSpaces = {
  " ": {
    "\n": new Array(maxCachedValues).fill(0).map((_3, index) => {
      return "\n" + " ".repeat(index);
    }),
    "\r": new Array(maxCachedValues).fill(0).map((_3, index) => {
      return "\r" + " ".repeat(index);
    }),
    "\r\n": new Array(maxCachedValues).fill(0).map((_3, index) => {
      return "\r\n" + " ".repeat(index);
    })
  },
  "	": {
    "\n": new Array(maxCachedValues).fill(0).map((_3, index) => {
      return "\n" + "	".repeat(index);
    }),
    "\r": new Array(maxCachedValues).fill(0).map((_3, index) => {
      return "\r" + "	".repeat(index);
    }),
    "\r\n": new Array(maxCachedValues).fill(0).map((_3, index) => {
      return "\r\n" + "	".repeat(index);
    })
  }
};
var supportedEols = ["\n", "\r", "\r\n"];

// node_modules/jsonc-parser/lib/esm/impl/format.js
function format(documentText, range, options) {
  let initialIndentLevel;
  let formatText;
  let formatTextStart;
  let rangeStart;
  let rangeEnd;
  if (range) {
    rangeStart = range.offset;
    rangeEnd = rangeStart + range.length;
    formatTextStart = rangeStart;
    while (formatTextStart > 0 && !isEOL(documentText, formatTextStart - 1)) {
      formatTextStart--;
    }
    let endOffset = rangeEnd;
    while (endOffset < documentText.length && !isEOL(documentText, endOffset)) {
      endOffset++;
    }
    formatText = documentText.substring(formatTextStart, endOffset);
    initialIndentLevel = computeIndentLevel(formatText, options);
  } else {
    formatText = documentText;
    initialIndentLevel = 0;
    formatTextStart = 0;
    rangeStart = 0;
    rangeEnd = documentText.length;
  }
  const eol = getEOL(options, documentText);
  const eolFastPathSupported = supportedEols.includes(eol);
  let numberLineBreaks = 0;
  let indentLevel = 0;
  let indentValue;
  if (options.insertSpaces) {
    indentValue = cachedSpaces[options.tabSize || 4] ?? repeat(cachedSpaces[1], options.tabSize || 4);
  } else {
    indentValue = "	";
  }
  const indentType = indentValue === "	" ? "	" : " ";
  let scanner = createScanner(formatText, false);
  let hasError = false;
  function newLinesAndIndent() {
    if (numberLineBreaks > 1) {
      return repeat(eol, numberLineBreaks) + repeat(indentValue, initialIndentLevel + indentLevel);
    }
    const amountOfSpaces = indentValue.length * (initialIndentLevel + indentLevel);
    if (!eolFastPathSupported || amountOfSpaces > cachedBreakLinesWithSpaces[indentType][eol].length) {
      return eol + repeat(indentValue, initialIndentLevel + indentLevel);
    }
    if (amountOfSpaces <= 0) {
      return eol;
    }
    return cachedBreakLinesWithSpaces[indentType][eol][amountOfSpaces];
  }
  function scanNext() {
    let token = scanner.scan();
    numberLineBreaks = 0;
    while (token === 15 || token === 14) {
      if (token === 14 && options.keepLines) {
        numberLineBreaks += 1;
      } else if (token === 14) {
        numberLineBreaks = 1;
      }
      token = scanner.scan();
    }
    hasError = token === 16 || scanner.getTokenError() !== 0;
    return token;
  }
  const editOperations = [];
  function addEdit(text, startOffset, endOffset) {
    if (!hasError && (!range || startOffset < rangeEnd && endOffset > rangeStart) && documentText.substring(startOffset, endOffset) !== text) {
      editOperations.push({ offset: startOffset, length: endOffset - startOffset, content: text });
    }
  }
  let firstToken = scanNext();
  if (options.keepLines && numberLineBreaks > 0) {
    addEdit(repeat(eol, numberLineBreaks), 0, 0);
  }
  if (firstToken !== 17) {
    let firstTokenStart = scanner.getTokenOffset() + formatTextStart;
    let initialIndent = indentValue.length * initialIndentLevel < 20 && options.insertSpaces ? cachedSpaces[indentValue.length * initialIndentLevel] : repeat(indentValue, initialIndentLevel);
    addEdit(initialIndent, formatTextStart, firstTokenStart);
  }
  while (firstToken !== 17) {
    let firstTokenEnd = scanner.getTokenOffset() + scanner.getTokenLength() + formatTextStart;
    let secondToken = scanNext();
    let replaceContent = "";
    let needsLineBreak = false;
    while (numberLineBreaks === 0 && (secondToken === 12 || secondToken === 13)) {
      let commentTokenStart = scanner.getTokenOffset() + formatTextStart;
      addEdit(cachedSpaces[1], firstTokenEnd, commentTokenStart);
      firstTokenEnd = scanner.getTokenOffset() + scanner.getTokenLength() + formatTextStart;
      needsLineBreak = secondToken === 12;
      replaceContent = needsLineBreak ? newLinesAndIndent() : "";
      secondToken = scanNext();
    }
    if (secondToken === 2) {
      if (firstToken !== 1) {
        indentLevel--;
      }
      ;
      if (options.keepLines && numberLineBreaks > 0 || !options.keepLines && firstToken !== 1) {
        replaceContent = newLinesAndIndent();
      } else if (options.keepLines) {
        replaceContent = cachedSpaces[1];
      }
    } else if (secondToken === 4) {
      if (firstToken !== 3) {
        indentLevel--;
      }
      ;
      if (options.keepLines && numberLineBreaks > 0 || !options.keepLines && firstToken !== 3) {
        replaceContent = newLinesAndIndent();
      } else if (options.keepLines) {
        replaceContent = cachedSpaces[1];
      }
    } else {
      switch (firstToken) {
        case 3:
        case 1:
          indentLevel++;
          if (options.keepLines && numberLineBreaks > 0 || !options.keepLines) {
            replaceContent = newLinesAndIndent();
          } else {
            replaceContent = cachedSpaces[1];
          }
          break;
        case 5:
          if (options.keepLines && numberLineBreaks > 0 || !options.keepLines) {
            replaceContent = newLinesAndIndent();
          } else {
            replaceContent = cachedSpaces[1];
          }
          break;
        case 12:
          replaceContent = newLinesAndIndent();
          break;
        case 13:
          if (numberLineBreaks > 0) {
            replaceContent = newLinesAndIndent();
          } else if (!needsLineBreak) {
            replaceContent = cachedSpaces[1];
          }
          break;
        case 6:
          if (options.keepLines && numberLineBreaks > 0) {
            replaceContent = newLinesAndIndent();
          } else if (!needsLineBreak) {
            replaceContent = cachedSpaces[1];
          }
          break;
        case 10:
          if (options.keepLines && numberLineBreaks > 0) {
            replaceContent = newLinesAndIndent();
          } else if (secondToken === 6 && !needsLineBreak) {
            replaceContent = "";
          }
          break;
        case 7:
        case 8:
        case 9:
        case 11:
        case 2:
        case 4:
          if (options.keepLines && numberLineBreaks > 0) {
            replaceContent = newLinesAndIndent();
          } else {
            if ((secondToken === 12 || secondToken === 13) && !needsLineBreak) {
              replaceContent = cachedSpaces[1];
            } else if (secondToken !== 5 && secondToken !== 17) {
              hasError = true;
            }
          }
          break;
        case 16:
          hasError = true;
          break;
      }
      if (numberLineBreaks > 0 && (secondToken === 12 || secondToken === 13)) {
        replaceContent = newLinesAndIndent();
      }
    }
    if (secondToken === 17) {
      if (options.keepLines && numberLineBreaks > 0) {
        replaceContent = newLinesAndIndent();
      } else {
        replaceContent = options.insertFinalNewline ? eol : "";
      }
    }
    const secondTokenStart = scanner.getTokenOffset() + formatTextStart;
    addEdit(replaceContent, firstTokenEnd, secondTokenStart);
    firstToken = secondToken;
  }
  return editOperations;
}
function repeat(s, count) {
  let result = "";
  for (let i = 0; i < count; i++) {
    result += s;
  }
  return result;
}
function computeIndentLevel(content, options) {
  let i = 0;
  let nChars = 0;
  const tabSize = options.tabSize || 4;
  while (i < content.length) {
    let ch = content.charAt(i);
    if (ch === cachedSpaces[1]) {
      nChars++;
    } else if (ch === "	") {
      nChars += tabSize;
    } else {
      break;
    }
    i++;
  }
  return Math.floor(nChars / tabSize);
}
function getEOL(options, text) {
  for (let i = 0; i < text.length; i++) {
    const ch = text.charAt(i);
    if (ch === "\r") {
      if (i + 1 < text.length && text.charAt(i + 1) === "\n") {
        return "\r\n";
      }
      return "\r";
    } else if (ch === "\n") {
      return "\n";
    }
  }
  return options && options.eol || "\n";
}
function isEOL(text, offset) {
  return "\r\n".indexOf(text.charAt(offset)) !== -1;
}

// node_modules/jsonc-parser/lib/esm/impl/parser.js
var ParseOptions;
(function(ParseOptions2) {
  ParseOptions2.DEFAULT = {
    allowTrailingComma: false
  };
})(ParseOptions || (ParseOptions = {}));
function parse(text, errors = [], options = ParseOptions.DEFAULT) {
  let currentProperty = null;
  let currentParent = [];
  const previousParents = [];
  function onValue(value) {
    if (Array.isArray(currentParent)) {
      currentParent.push(value);
    } else if (currentProperty !== null) {
      currentParent[currentProperty] = value;
    }
  }
  const visitor = {
    onObjectBegin: () => {
      const object = {};
      onValue(object);
      previousParents.push(currentParent);
      currentParent = object;
      currentProperty = null;
    },
    onObjectProperty: (name) => {
      currentProperty = name;
    },
    onObjectEnd: () => {
      currentParent = previousParents.pop();
    },
    onArrayBegin: () => {
      const array = [];
      onValue(array);
      previousParents.push(currentParent);
      currentParent = array;
      currentProperty = null;
    },
    onArrayEnd: () => {
      currentParent = previousParents.pop();
    },
    onLiteralValue: onValue,
    onError: (error, offset, length) => {
      errors.push({ error, offset, length });
    }
  };
  visit(text, visitor, options);
  return currentParent[0];
}
function parseTree(text, errors = [], options = ParseOptions.DEFAULT) {
  let currentParent = { type: "array", offset: -1, length: -1, children: [], parent: void 0 };
  function ensurePropertyComplete(endOffset) {
    if (currentParent.type === "property") {
      currentParent.length = endOffset - currentParent.offset;
      currentParent = currentParent.parent;
    }
  }
  function onValue(valueNode) {
    currentParent.children.push(valueNode);
    return valueNode;
  }
  const visitor = {
    onObjectBegin: (offset) => {
      currentParent = onValue({ type: "object", offset, length: -1, parent: currentParent, children: [] });
    },
    onObjectProperty: (name, offset, length) => {
      currentParent = onValue({ type: "property", offset, length: -1, parent: currentParent, children: [] });
      currentParent.children.push({ type: "string", value: name, offset, length, parent: currentParent });
    },
    onObjectEnd: (offset, length) => {
      ensurePropertyComplete(offset + length);
      currentParent.length = offset + length - currentParent.offset;
      currentParent = currentParent.parent;
      ensurePropertyComplete(offset + length);
    },
    onArrayBegin: (offset, length) => {
      currentParent = onValue({ type: "array", offset, length: -1, parent: currentParent, children: [] });
    },
    onArrayEnd: (offset, length) => {
      currentParent.length = offset + length - currentParent.offset;
      currentParent = currentParent.parent;
      ensurePropertyComplete(offset + length);
    },
    onLiteralValue: (value, offset, length) => {
      onValue({ type: getNodeType(value), offset, length, parent: currentParent, value });
      ensurePropertyComplete(offset + length);
    },
    onSeparator: (sep3, offset, length) => {
      if (currentParent.type === "property") {
        if (sep3 === ":") {
          currentParent.colonOffset = offset;
        } else if (sep3 === ",") {
          ensurePropertyComplete(offset);
        }
      }
    },
    onError: (error, offset, length) => {
      errors.push({ error, offset, length });
    }
  };
  visit(text, visitor, options);
  const result = currentParent.children[0];
  if (result) {
    delete result.parent;
  }
  return result;
}
function findNodeAtLocation(root2, path2) {
  if (!root2) {
    return void 0;
  }
  let node = root2;
  for (let segment of path2) {
    if (typeof segment === "string") {
      if (node.type !== "object" || !Array.isArray(node.children)) {
        return void 0;
      }
      let found = false;
      for (const propertyNode of node.children) {
        if (Array.isArray(propertyNode.children) && propertyNode.children[0].value === segment && propertyNode.children.length === 2) {
          node = propertyNode.children[1];
          found = true;
          break;
        }
      }
      if (!found) {
        return void 0;
      }
    } else {
      const index = segment;
      if (node.type !== "array" || index < 0 || !Array.isArray(node.children) || index >= node.children.length) {
        return void 0;
      }
      node = node.children[index];
    }
  }
  return node;
}
function visit(text, visitor, options = ParseOptions.DEFAULT) {
  const _scanner = createScanner(text, false);
  const _jsonPath = [];
  let suppressedCallbacks = 0;
  function toNoArgVisit(visitFunction) {
    return visitFunction ? () => suppressedCallbacks === 0 && visitFunction(_scanner.getTokenOffset(), _scanner.getTokenLength(), _scanner.getTokenStartLine(), _scanner.getTokenStartCharacter()) : () => true;
  }
  function toOneArgVisit(visitFunction) {
    return visitFunction ? (arg) => suppressedCallbacks === 0 && visitFunction(arg, _scanner.getTokenOffset(), _scanner.getTokenLength(), _scanner.getTokenStartLine(), _scanner.getTokenStartCharacter()) : () => true;
  }
  function toOneArgVisitWithPath(visitFunction) {
    return visitFunction ? (arg) => suppressedCallbacks === 0 && visitFunction(arg, _scanner.getTokenOffset(), _scanner.getTokenLength(), _scanner.getTokenStartLine(), _scanner.getTokenStartCharacter(), () => _jsonPath.slice()) : () => true;
  }
  function toBeginVisit(visitFunction) {
    return visitFunction ? () => {
      if (suppressedCallbacks > 0) {
        suppressedCallbacks++;
      } else {
        let cbReturn = visitFunction(_scanner.getTokenOffset(), _scanner.getTokenLength(), _scanner.getTokenStartLine(), _scanner.getTokenStartCharacter(), () => _jsonPath.slice());
        if (cbReturn === false) {
          suppressedCallbacks = 1;
        }
      }
    } : () => true;
  }
  function toEndVisit(visitFunction) {
    return visitFunction ? () => {
      if (suppressedCallbacks > 0) {
        suppressedCallbacks--;
      }
      if (suppressedCallbacks === 0) {
        visitFunction(_scanner.getTokenOffset(), _scanner.getTokenLength(), _scanner.getTokenStartLine(), _scanner.getTokenStartCharacter());
      }
    } : () => true;
  }
  const onObjectBegin = toBeginVisit(visitor.onObjectBegin), onObjectProperty = toOneArgVisitWithPath(visitor.onObjectProperty), onObjectEnd = toEndVisit(visitor.onObjectEnd), onArrayBegin = toBeginVisit(visitor.onArrayBegin), onArrayEnd = toEndVisit(visitor.onArrayEnd), onLiteralValue = toOneArgVisitWithPath(visitor.onLiteralValue), onSeparator = toOneArgVisit(visitor.onSeparator), onComment = toNoArgVisit(visitor.onComment), onError = toOneArgVisit(visitor.onError);
  const disallowComments = options && options.disallowComments;
  const allowTrailingComma = options && options.allowTrailingComma;
  function scanNext() {
    while (true) {
      const token = _scanner.scan();
      switch (_scanner.getTokenError()) {
        case 4:
          handleError(
            14
            /* ParseErrorCode.InvalidUnicode */
          );
          break;
        case 5:
          handleError(
            15
            /* ParseErrorCode.InvalidEscapeCharacter */
          );
          break;
        case 3:
          handleError(
            13
            /* ParseErrorCode.UnexpectedEndOfNumber */
          );
          break;
        case 1:
          if (!disallowComments) {
            handleError(
              11
              /* ParseErrorCode.UnexpectedEndOfComment */
            );
          }
          break;
        case 2:
          handleError(
            12
            /* ParseErrorCode.UnexpectedEndOfString */
          );
          break;
        case 6:
          handleError(
            16
            /* ParseErrorCode.InvalidCharacter */
          );
          break;
      }
      switch (token) {
        case 12:
        case 13:
          if (disallowComments) {
            handleError(
              10
              /* ParseErrorCode.InvalidCommentToken */
            );
          } else {
            onComment();
          }
          break;
        case 16:
          handleError(
            1
            /* ParseErrorCode.InvalidSymbol */
          );
          break;
        case 15:
        case 14:
          break;
        default:
          return token;
      }
    }
  }
  function handleError(error, skipUntilAfter = [], skipUntil = []) {
    onError(error);
    if (skipUntilAfter.length + skipUntil.length > 0) {
      let token = _scanner.getToken();
      while (token !== 17) {
        if (skipUntilAfter.indexOf(token) !== -1) {
          scanNext();
          break;
        } else if (skipUntil.indexOf(token) !== -1) {
          break;
        }
        token = scanNext();
      }
    }
  }
  function parseString(isValue) {
    const value = _scanner.getTokenValue();
    if (isValue) {
      onLiteralValue(value);
    } else {
      onObjectProperty(value);
      _jsonPath.push(value);
    }
    scanNext();
    return true;
  }
  function parseLiteral() {
    switch (_scanner.getToken()) {
      case 11:
        const tokenValue = _scanner.getTokenValue();
        let value = Number(tokenValue);
        if (isNaN(value)) {
          handleError(
            2
            /* ParseErrorCode.InvalidNumberFormat */
          );
          value = 0;
        }
        onLiteralValue(value);
        break;
      case 7:
        onLiteralValue(null);
        break;
      case 8:
        onLiteralValue(true);
        break;
      case 9:
        onLiteralValue(false);
        break;
      default:
        return false;
    }
    scanNext();
    return true;
  }
  function parseProperty() {
    if (_scanner.getToken() !== 10) {
      handleError(3, [], [
        2,
        5
        /* SyntaxKind.CommaToken */
      ]);
      return false;
    }
    parseString(false);
    if (_scanner.getToken() === 6) {
      onSeparator(":");
      scanNext();
      if (!parseValue()) {
        handleError(4, [], [
          2,
          5
          /* SyntaxKind.CommaToken */
        ]);
      }
    } else {
      handleError(5, [], [
        2,
        5
        /* SyntaxKind.CommaToken */
      ]);
    }
    _jsonPath.pop();
    return true;
  }
  function parseObject() {
    onObjectBegin();
    scanNext();
    let needsComma = false;
    while (_scanner.getToken() !== 2 && _scanner.getToken() !== 17) {
      if (_scanner.getToken() === 5) {
        if (!needsComma) {
          handleError(4, [], []);
        }
        onSeparator(",");
        scanNext();
        if (_scanner.getToken() === 2 && allowTrailingComma) {
          break;
        }
      } else if (needsComma) {
        handleError(6, [], []);
      }
      if (!parseProperty()) {
        handleError(4, [], [
          2,
          5
          /* SyntaxKind.CommaToken */
        ]);
      }
      needsComma = true;
    }
    onObjectEnd();
    if (_scanner.getToken() !== 2) {
      handleError(7, [
        2
        /* SyntaxKind.CloseBraceToken */
      ], []);
    } else {
      scanNext();
    }
    return true;
  }
  function parseArray() {
    onArrayBegin();
    scanNext();
    let isFirstElement = true;
    let needsComma = false;
    while (_scanner.getToken() !== 4 && _scanner.getToken() !== 17) {
      if (_scanner.getToken() === 5) {
        if (!needsComma) {
          handleError(4, [], []);
        }
        onSeparator(",");
        scanNext();
        if (_scanner.getToken() === 4 && allowTrailingComma) {
          break;
        }
      } else if (needsComma) {
        handleError(6, [], []);
      }
      if (isFirstElement) {
        _jsonPath.push(0);
        isFirstElement = false;
      } else {
        _jsonPath[_jsonPath.length - 1]++;
      }
      if (!parseValue()) {
        handleError(4, [], [
          4,
          5
          /* SyntaxKind.CommaToken */
        ]);
      }
      needsComma = true;
    }
    onArrayEnd();
    if (!isFirstElement) {
      _jsonPath.pop();
    }
    if (_scanner.getToken() !== 4) {
      handleError(8, [
        4
        /* SyntaxKind.CloseBracketToken */
      ], []);
    } else {
      scanNext();
    }
    return true;
  }
  function parseValue() {
    switch (_scanner.getToken()) {
      case 3:
        return parseArray();
      case 1:
        return parseObject();
      case 10:
        return parseString(true);
      default:
        return parseLiteral();
    }
  }
  scanNext();
  if (_scanner.getToken() === 17) {
    if (options.allowEmptyContent) {
      return true;
    }
    handleError(4, [], []);
    return false;
  }
  if (!parseValue()) {
    handleError(4, [], []);
    return false;
  }
  if (_scanner.getToken() !== 17) {
    handleError(9, [], []);
  }
  return true;
}
function getNodeType(value) {
  switch (typeof value) {
    case "boolean":
      return "boolean";
    case "number":
      return "number";
    case "string":
      return "string";
    case "object": {
      if (!value) {
        return "null";
      } else if (Array.isArray(value)) {
        return "array";
      }
      return "object";
    }
    default:
      return "null";
  }
}

// node_modules/jsonc-parser/lib/esm/impl/edit.js
function setProperty(text, originalPath, value, options) {
  const path2 = originalPath.slice();
  const errors = [];
  const root2 = parseTree(text, errors);
  let parent = void 0;
  let lastSegment = void 0;
  while (path2.length > 0) {
    lastSegment = path2.pop();
    parent = findNodeAtLocation(root2, path2);
    if (parent === void 0 && value !== void 0) {
      if (typeof lastSegment === "string") {
        value = { [lastSegment]: value };
      } else {
        value = [value];
      }
    } else {
      break;
    }
  }
  if (!parent) {
    if (value === void 0) {
      throw new Error("Can not delete in empty document");
    }
    return withFormatting(text, { offset: root2 ? root2.offset : 0, length: root2 ? root2.length : 0, content: JSON.stringify(value) }, options);
  } else if (parent.type === "object" && typeof lastSegment === "string" && Array.isArray(parent.children)) {
    const existing = findNodeAtLocation(parent, [lastSegment]);
    if (existing !== void 0) {
      if (value === void 0) {
        if (!existing.parent) {
          throw new Error("Malformed AST");
        }
        const propertyIndex = parent.children.indexOf(existing.parent);
        let removeBegin;
        let removeEnd = existing.parent.offset + existing.parent.length;
        if (propertyIndex > 0) {
          let previous = parent.children[propertyIndex - 1];
          removeBegin = previous.offset + previous.length;
        } else {
          removeBegin = parent.offset + 1;
          if (parent.children.length > 1) {
            let next = parent.children[1];
            removeEnd = next.offset;
          }
        }
        return withFormatting(text, { offset: removeBegin, length: removeEnd - removeBegin, content: "" }, options);
      } else {
        return withFormatting(text, { offset: existing.offset, length: existing.length, content: JSON.stringify(value) }, options);
      }
    } else {
      if (value === void 0) {
        return [];
      }
      const newProperty = `${JSON.stringify(lastSegment)}: ${JSON.stringify(value)}`;
      const index = options.getInsertionIndex ? options.getInsertionIndex(parent.children.map((p2) => p2.children[0].value)) : parent.children.length;
      let edit2;
      if (index > 0) {
        let previous = parent.children[index - 1];
        edit2 = { offset: previous.offset + previous.length, length: 0, content: "," + newProperty };
      } else if (parent.children.length === 0) {
        edit2 = { offset: parent.offset + 1, length: 0, content: newProperty };
      } else {
        edit2 = { offset: parent.offset + 1, length: 0, content: newProperty + "," };
      }
      return withFormatting(text, edit2, options);
    }
  } else if (parent.type === "array" && typeof lastSegment === "number" && Array.isArray(parent.children)) {
    const insertIndex = lastSegment;
    if (insertIndex === -1) {
      const newProperty = `${JSON.stringify(value)}`;
      let edit2;
      if (parent.children.length === 0) {
        edit2 = { offset: parent.offset + 1, length: 0, content: newProperty };
      } else {
        const previous = parent.children[parent.children.length - 1];
        edit2 = { offset: previous.offset + previous.length, length: 0, content: "," + newProperty };
      }
      return withFormatting(text, edit2, options);
    } else if (value === void 0 && parent.children.length >= 0) {
      const removalIndex = lastSegment;
      const toRemove = parent.children[removalIndex];
      let edit2;
      if (parent.children.length === 1) {
        edit2 = { offset: parent.offset + 1, length: parent.length - 2, content: "" };
      } else if (parent.children.length - 1 === removalIndex) {
        let previous = parent.children[removalIndex - 1];
        let offset = previous.offset + previous.length;
        let parentEndOffset = parent.offset + parent.length;
        edit2 = { offset, length: parentEndOffset - 2 - offset, content: "" };
      } else {
        edit2 = { offset: toRemove.offset, length: parent.children[removalIndex + 1].offset - toRemove.offset, content: "" };
      }
      return withFormatting(text, edit2, options);
    } else if (value !== void 0) {
      let edit2;
      const newProperty = `${JSON.stringify(value)}`;
      if (!options.isArrayInsertion && parent.children.length > lastSegment) {
        const toModify = parent.children[lastSegment];
        edit2 = { offset: toModify.offset, length: toModify.length, content: newProperty };
      } else if (parent.children.length === 0 || lastSegment === 0) {
        edit2 = { offset: parent.offset + 1, length: 0, content: parent.children.length === 0 ? newProperty : newProperty + "," };
      } else {
        const index = lastSegment > parent.children.length ? parent.children.length : lastSegment;
        const previous = parent.children[index - 1];
        edit2 = { offset: previous.offset + previous.length, length: 0, content: "," + newProperty };
      }
      return withFormatting(text, edit2, options);
    } else {
      throw new Error(`Can not ${value === void 0 ? "remove" : options.isArrayInsertion ? "insert" : "modify"} Array index ${insertIndex} as length is not sufficient`);
    }
  } else {
    throw new Error(`Can not add ${typeof lastSegment !== "number" ? "index" : "property"} to parent of type ${parent.type}`);
  }
}
function withFormatting(text, edit2, options) {
  if (!options.formattingOptions) {
    return [edit2];
  }
  let newText = applyEdit(text, edit2);
  let begin = edit2.offset;
  let end = edit2.offset + edit2.content.length;
  if (edit2.length === 0 || edit2.content.length === 0) {
    while (begin > 0 && !isEOL(newText, begin - 1)) {
      begin--;
    }
    while (end < newText.length && !isEOL(newText, end)) {
      end++;
    }
  }
  const edits = format(newText, { offset: begin, length: end - begin }, { ...options.formattingOptions, keepLines: false });
  for (let i = edits.length - 1; i >= 0; i--) {
    const edit3 = edits[i];
    newText = applyEdit(newText, edit3);
    begin = Math.min(begin, edit3.offset);
    end = Math.max(end, edit3.offset + edit3.length);
    end += edit3.content.length - edit3.length;
  }
  const editLength = text.length - (newText.length - end) - begin;
  return [{ offset: begin, length: editLength, content: newText.substring(begin, end) }];
}
function applyEdit(text, edit2) {
  return text.substring(0, edit2.offset) + edit2.content + text.substring(edit2.offset + edit2.length);
}

// node_modules/jsonc-parser/lib/esm/main.js
var ScanError;
(function(ScanError2) {
  ScanError2[ScanError2["None"] = 0] = "None";
  ScanError2[ScanError2["UnexpectedEndOfComment"] = 1] = "UnexpectedEndOfComment";
  ScanError2[ScanError2["UnexpectedEndOfString"] = 2] = "UnexpectedEndOfString";
  ScanError2[ScanError2["UnexpectedEndOfNumber"] = 3] = "UnexpectedEndOfNumber";
  ScanError2[ScanError2["InvalidUnicode"] = 4] = "InvalidUnicode";
  ScanError2[ScanError2["InvalidEscapeCharacter"] = 5] = "InvalidEscapeCharacter";
  ScanError2[ScanError2["InvalidCharacter"] = 6] = "InvalidCharacter";
})(ScanError || (ScanError = {}));
var SyntaxKind;
(function(SyntaxKind2) {
  SyntaxKind2[SyntaxKind2["OpenBraceToken"] = 1] = "OpenBraceToken";
  SyntaxKind2[SyntaxKind2["CloseBraceToken"] = 2] = "CloseBraceToken";
  SyntaxKind2[SyntaxKind2["OpenBracketToken"] = 3] = "OpenBracketToken";
  SyntaxKind2[SyntaxKind2["CloseBracketToken"] = 4] = "CloseBracketToken";
  SyntaxKind2[SyntaxKind2["CommaToken"] = 5] = "CommaToken";
  SyntaxKind2[SyntaxKind2["ColonToken"] = 6] = "ColonToken";
  SyntaxKind2[SyntaxKind2["NullKeyword"] = 7] = "NullKeyword";
  SyntaxKind2[SyntaxKind2["TrueKeyword"] = 8] = "TrueKeyword";
  SyntaxKind2[SyntaxKind2["FalseKeyword"] = 9] = "FalseKeyword";
  SyntaxKind2[SyntaxKind2["StringLiteral"] = 10] = "StringLiteral";
  SyntaxKind2[SyntaxKind2["NumericLiteral"] = 11] = "NumericLiteral";
  SyntaxKind2[SyntaxKind2["LineCommentTrivia"] = 12] = "LineCommentTrivia";
  SyntaxKind2[SyntaxKind2["BlockCommentTrivia"] = 13] = "BlockCommentTrivia";
  SyntaxKind2[SyntaxKind2["LineBreakTrivia"] = 14] = "LineBreakTrivia";
  SyntaxKind2[SyntaxKind2["Trivia"] = 15] = "Trivia";
  SyntaxKind2[SyntaxKind2["Unknown"] = 16] = "Unknown";
  SyntaxKind2[SyntaxKind2["EOF"] = 17] = "EOF";
})(SyntaxKind || (SyntaxKind = {}));
var parse2 = parse;
var parseTree2 = parseTree;
var ParseErrorCode;
(function(ParseErrorCode2) {
  ParseErrorCode2[ParseErrorCode2["InvalidSymbol"] = 1] = "InvalidSymbol";
  ParseErrorCode2[ParseErrorCode2["InvalidNumberFormat"] = 2] = "InvalidNumberFormat";
  ParseErrorCode2[ParseErrorCode2["PropertyNameExpected"] = 3] = "PropertyNameExpected";
  ParseErrorCode2[ParseErrorCode2["ValueExpected"] = 4] = "ValueExpected";
  ParseErrorCode2[ParseErrorCode2["ColonExpected"] = 5] = "ColonExpected";
  ParseErrorCode2[ParseErrorCode2["CommaExpected"] = 6] = "CommaExpected";
  ParseErrorCode2[ParseErrorCode2["CloseBraceExpected"] = 7] = "CloseBraceExpected";
  ParseErrorCode2[ParseErrorCode2["CloseBracketExpected"] = 8] = "CloseBracketExpected";
  ParseErrorCode2[ParseErrorCode2["EndOfFileExpected"] = 9] = "EndOfFileExpected";
  ParseErrorCode2[ParseErrorCode2["InvalidCommentToken"] = 10] = "InvalidCommentToken";
  ParseErrorCode2[ParseErrorCode2["UnexpectedEndOfComment"] = 11] = "UnexpectedEndOfComment";
  ParseErrorCode2[ParseErrorCode2["UnexpectedEndOfString"] = 12] = "UnexpectedEndOfString";
  ParseErrorCode2[ParseErrorCode2["UnexpectedEndOfNumber"] = 13] = "UnexpectedEndOfNumber";
  ParseErrorCode2[ParseErrorCode2["InvalidUnicode"] = 14] = "InvalidUnicode";
  ParseErrorCode2[ParseErrorCode2["InvalidEscapeCharacter"] = 15] = "InvalidEscapeCharacter";
  ParseErrorCode2[ParseErrorCode2["InvalidCharacter"] = 16] = "InvalidCharacter";
})(ParseErrorCode || (ParseErrorCode = {}));
function printParseErrorCode(code) {
  switch (code) {
    case 1:
      return "InvalidSymbol";
    case 2:
      return "InvalidNumberFormat";
    case 3:
      return "PropertyNameExpected";
    case 4:
      return "ValueExpected";
    case 5:
      return "ColonExpected";
    case 6:
      return "CommaExpected";
    case 7:
      return "CloseBraceExpected";
    case 8:
      return "CloseBracketExpected";
    case 9:
      return "EndOfFileExpected";
    case 10:
      return "InvalidCommentToken";
    case 11:
      return "UnexpectedEndOfComment";
    case 12:
      return "UnexpectedEndOfString";
    case 13:
      return "UnexpectedEndOfNumber";
    case 14:
      return "InvalidUnicode";
    case 15:
      return "InvalidEscapeCharacter";
    case 16:
      return "InvalidCharacter";
  }
  return "<unknown ParseErrorCode>";
}
function modify(text, path2, value, options) {
  return setProperty(text, path2, value, options);
}
function applyEdits(text, edits) {
  let sortedEdits = edits.slice(0).sort((a, b3) => {
    const diff = a.offset - b3.offset;
    if (diff === 0) {
      return a.length - b3.length;
    }
    return diff;
  });
  let lastModifiedOffset = text.length;
  for (let i = sortedEdits.length - 1; i >= 0; i--) {
    let e2 = sortedEdits[i];
    if (e2.offset + e2.length <= lastModifiedOffset) {
      text = applyEdit(text, e2);
    } else {
      throw new Error("Overlapping edit");
    }
    lastModifiedOffset = e2.offset;
  }
  return text;
}

// src/core/launch.ts
import { dirname as dirname2, isAbsolute as isAbsolute2, resolve as resolve2 } from "node:path";
function normalizeProvider(provider) {
  const value = provider?.trim();
  return !value || value === "default" || value === "\u9ED8\u8BA4" ? null : value;
}
function normalize(entry, file, path2, fallback) {
  const envKeys = Object.keys(entry.env ?? {});
  const command = entry.command && expandTilde(entry.command);
  return {
    cli: entry.cli.trim(),
    provider: normalizeProvider(entry.provider),
    model: entry.model?.trim() || null,
    thinking: entry.thinking?.trim() || null,
    fallback,
    ...command && { command: !isAbsolute2(command) && /[/\\]/.test(command) ? resolve2(dirname2(file), command) : command },
    ...entry.args?.length && { args: entry.args },
    // 启动计划可序列化。环境值只在实际启动目标进程时读取。
    ...envKeys.length && { envKeys, envSource: { file, path: [...path2, "env"] } }
  };
}
function configuredCommands(config) {
  const commands = /* @__PURE__ */ new Map();
  function visit2(entry) {
    if (!commands.has(entry.cli)) commands.set(entry.cli, /* @__PURE__ */ new Set());
    commands.get(entry.cli).add(entry.command);
    entry.fallback.forEach(visit2);
  }
  config.launches.forEach(visit2);
  return commands;
}
function collectLaunches(layers) {
  const bindings = /* @__PURE__ */ new Map();
  const definitions = /* @__PURE__ */ new Map();
  for (const { file, defaults, bots, roles, launches: launches2 } of layers) {
    let bind2 = function(path2, entry) {
      if (entry) bindings.set(path2.join("."), { entry, file, path: [...path2, "launch"] });
    };
    var bind = bind2;
    for (const [name, entry] of Object.entries(launches2 ?? {})) definitions.set(name, { entry, file });
    bind2(["defaults"], defaults?.launch);
    for (const [ref, bot] of Object.entries(bots ?? {})) bind2(["bots", ref], bot.launch);
    for (const [id, role] of Object.entries(roles ?? {})) bind2(["roles", id], role.launch);
  }
  const namedLaunches = /* @__PURE__ */ new Map();
  const visiting = /* @__PURE__ */ new Set();
  function expand(entry, file, path2) {
    if (typeof entry === "string") return named(entry, file, path2);
    const fallback = (entry.fallback ?? []).map((item, index) => expand(item, file, [...path2, "fallback", index]));
    return normalize(entry, file, path2, fallback);
  }
  function named(name, file, path2) {
    const cached = namedLaunches.get(name);
    if (cached) return cached;
    const definition = definitions.get(name);
    if (!definition || visiting.has(name)) {
      const key = path2.map((part, i) => typeof part === "number" ? `[${part}]` : (i ? "." : "") + part).join("");
      const reason = definition ? `circular launch reference: ${[...visiting, name].join(" -> ")}` : `unknown launch "${name}"`;
      throw new Error(`Invalid config (${file}) ${key}: ${reason}`);
    }
    visiting.add(name);
    const launch = {
      ...expand(definition.entry, definition.file, ["launches", name]),
      name,
      matchedBy: "launches." + name,
      sourceFile: definition.file
    };
    visiting.delete(name);
    namedLaunches.set(name, launch);
    return launch;
  }
  for (const [name, { file }] of definitions) named(name, file, ["launches", name]);
  const launches = /* @__PURE__ */ new Map();
  for (const [matchedBy, { entry, file, path: path2 }] of bindings) {
    const launch = expand(entry, file, path2);
    launches.set(matchedBy, { ...launch, matchedBy, sourceFile: launch.sourceFile ?? file });
  }
  return { launches, namedLaunches };
}
function resolveLaunch(config, {
  role,
  botRef,
  overrides = {},
  fallbackIndex = null
} = {}) {
  const { launches, namedLaunches } = config;
  let base;
  if (overrides.launch !== void 0) {
    if (overrides.cli !== void 0) throw new Error("Choose either --launch or --cli.");
    const named = namedLaunches.get(overrides.launch);
    if (!named) throw new Error(`Unknown launch "${overrides.launch}". Define it in launches or check --launch.`);
    base = { ...named, matchedBy: "explicit" };
  } else {
    base = (role && launches.get(`roles.${role.team}/${role.role}`)) ?? (botRef ? launches.get("bots." + botRef) : void 0) ?? launches.get("defaults");
  }
  if (fallbackIndex !== null) {
    const next = base?.fallback[fallbackIndex];
    if (!base || !next) throw new Error(`Fallback index ${fallbackIndex} out of range for ${base?.matchedBy ?? "defaults"} (available: ${base?.fallback.length ?? 0}).`);
    base = { ...next, sourceFile: next.sourceFile ?? base.sourceFile, matchedBy: `${base.matchedBy}.fallback[${fallbackIndex}]` };
  }
  if (overrides.cli && overrides.cli !== base?.cli) {
    base = { ...normalize({ cli: overrides.cli }, config.file, [], []), matchedBy: "explicit", sourceFile: null };
  }
  if (!base) throw new Error(`No launch found for "${botRef ?? "defaults"}" in ${config.file}. Set defaults.launch or a specific launch.`);
  return {
    ...base,
    provider: overrides.provider !== void 0 ? normalizeProvider(overrides.provider) : base.provider,
    model: overrides.model ?? base.model,
    thinking: overrides.thinking ?? base.thinking
  };
}

// src/core/jsonc.ts
import { readFileSync as readFileSync2 } from "node:fs";
function parseJsonc(source, label = "<jsonc>") {
  const errors = [];
  const parsed = parse2(source, errors, {
    allowTrailingComma: true,
    disallowComments: false
  });
  if (errors.length > 0) {
    const first = errors[0];
    const code = printParseErrorCode(first.error);
    throw new Error(`Failed to parse JSONC (${label}): ${code} at offset ${first.offset}`);
  }
  return parsed;
}
function readJsoncFile(filePath) {
  const raw = readFileSync2(filePath, "utf8");
  return parseJsonc(raw, filePath);
}

// src/core/repo-docs.ts
import {
  existsSync as existsSync3,
  mkdirSync,
  readdirSync as readdirSync2,
  readFileSync as readFileSync3,
  realpathSync as realpathSync2,
  statSync as statSync2,
  writeFileSync
} from "node:fs";
import { spawnSync } from "node:child_process";
import { basename as basename2, dirname as dirname3, isAbsolute as isAbsolute3, join as join4, relative as relative2, resolve as resolve3 } from "node:path";
function realOrResolve(targetPath) {
  const abs = resolve3(targetPath);
  try {
    return realpathSync2(abs);
  } catch {
    return abs;
  }
}
function isInsideDir(targetPath, baseDir) {
  const rel = relative2(realOrResolve(baseDir), realOrResolve(targetPath));
  return rel === "" || !rel.startsWith("..") && !isAbsolute3(rel);
}
function isInsideBotsHome(targetPath, homeOpts) {
  const paths = resolveBotsPaths(homeOpts);
  return isInsideDir(targetPath, isPersonalWorkspace(paths.home) ? paths.metaDir : paths.home);
}
function safeJoinInside(baseDir, relPath) {
  if (!relPath || typeof relPath !== "string") {
    throw new Error("Expected a non-empty relative file path.");
  }
  if (isAbsolute3(relPath)) {
    throw new Error(`Path must be relative, got absolute path: "${relPath}"`);
  }
  const base = resolve3(baseDir);
  const full = resolve3(base, relPath);
  const rel = relative2(base, full);
  if (rel === "" || rel.startsWith("..") || isAbsolute3(rel)) {
    throw new Error(`Path escapes target directory: "${relPath}"`);
  }
  return full;
}
function encodeRepoPath(absPath) {
  const trimmed = resolve3(absPath).replace(/[/\\]+$/, "");
  let encoded = trimmed.replace(/[:/\\]+/g, "--");
  if (!encoded.startsWith("--")) {
    encoded = `--${encoded}`;
  }
  if (!encoded.endsWith("--")) {
    encoded = `${encoded}--`;
  }
  return encoded;
}
function resolveCanonicalRepoRoot(targetDir) {
  const abs = realOrResolve(targetDir);
  if (!existsSync3(abs)) {
    return abs;
  }
  const probeDir = statSync2(abs).isDirectory() ? abs : dirname3(abs);
  const res = spawnSync(
    "git",
    ["-C", probeDir, "rev-parse", "--path-format=absolute", "--git-common-dir"],
    { encoding: "utf8" }
  );
  let gitCommonDir = res.status === 0 ? res.stdout.trim() : "";
  if (!gitCommonDir) {
    const fallback = spawnSync("git", ["-C", probeDir, "rev-parse", "--git-common-dir"], {
      encoding: "utf8"
    });
    if (fallback.status === 0 && fallback.stdout.trim()) {
      gitCommonDir = resolve3(probeDir, fallback.stdout.trim());
    }
  }
  if (!gitCommonDir) {
    return probeDir;
  }
  const resolvedGitDir = realOrResolve(gitCommonDir);
  if (basename2(resolvedGitDir) === ".git") {
    return dirname3(resolvedGitDir);
  }
  return resolvedGitDir;
}
function resolveRepoContext({
  cwd,
  repo = null,
  noRepo = false,
  homeOpts
} = {}) {
  if (noRepo) return null;
  const paths = resolveBotsPaths(homeOpts);
  const rawTarget = repo ? resolve3(repo) : cwd ? resolve3(cwd) : null;
  if (!rawTarget) return null;
  if (!repo && isInsideBotsHome(rawTarget, paths.home)) {
    return null;
  }
  const repoRoot = resolveCanonicalRepoRoot(rawTarget);
  const encoded = encodeRepoPath(repoRoot);
  const dir = join4(paths.repoDocsDir, encoded);
  const agentsPath = join4(dir, "AGENTS.md");
  const skillsPath = join4(dir, "skills");
  return {
    repoRoot,
    encoded,
    dir,
    exists: existsSync3(dir) && statSync2(dir).isDirectory(),
    agentsFile: existsSync3(agentsPath) && statSync2(agentsPath).isFile() ? agentsPath : null,
    skillsDir: existsSync3(skillsPath) && statSync2(skillsPath).isDirectory() ? skillsPath : null
  };
}
function listRepoDocs(homeOpts) {
  const paths = resolveBotsPaths(homeOpts);
  if (!existsSync3(paths.repoDocsDir)) return [];
  const items = [];
  for (const entry of readdirSync2(paths.repoDocsDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const dir = join4(paths.repoDocsDir, entry.name);
    const agentsPath = join4(dir, "AGENTS.md");
    const skillsPath = join4(dir, "skills");
    const skillNames = existsSync3(skillsPath) && statSync2(skillsPath).isDirectory() ? readdirSync2(skillsPath, { withFileTypes: true }).filter((d3) => d3.isDirectory()).map((d3) => d3.name).sort() : [];
    items.push({
      encoded: entry.name,
      dir,
      hasAgents: existsSync3(agentsPath) && statSync2(agentsPath).isFile(),
      skills: skillNames
    });
  }
  return items.sort((a, b3) => a.encoded.localeCompare(b3.encoded));
}
function readRepoDoc({
  cwd,
  repo,
  file = "AGENTS.md",
  homeOpts
} = {}) {
  const ctx = resolveRepoContext({ cwd, repo, homeOpts });
  if (!ctx) {
    throw new Error(
      "Could not resolve a target repository. Pass --repo <path> or run from inside a target repository."
    );
  }
  const targetFile = safeJoinInside(ctx.dir, file);
  if (!existsSync3(targetFile)) {
    throw new Error(`Repo memory file not found: ${targetFile}`);
  }
  return {
    ...ctx,
    file: targetFile,
    content: readFileSync3(targetFile, "utf8")
  };
}
function writeRepoDoc({
  cwd,
  repo,
  file = "AGENTS.md",
  content,
  append = false,
  homeOpts
}) {
  if (typeof content !== "string") {
    throw new Error("Missing content to write.");
  }
  const ctx = resolveRepoContext({ cwd, repo, homeOpts });
  if (!ctx) {
    throw new Error(
      "Could not resolve a target repository. Pass --repo <path> or run from inside a target repository."
    );
  }
  const targetFile = safeJoinInside(ctx.dir, file);
  mkdirSync(dirname3(targetFile), { recursive: true });
  if (append && existsSync3(targetFile)) {
    const existing = readFileSync3(targetFile, "utf8");
    const sep3 = existing.length === 0 || existing.endsWith("\n") ? "" : "\n";
    writeFileSync(targetFile, `${existing}${sep3}${content}`, "utf8");
  } else {
    writeFileSync(targetFile, content, "utf8");
  }
  return {
    ...ctx,
    file: targetFile,
    append: Boolean(append)
  };
}

// src/core/local-config.ts
var scopes = ["cwd", "bot", "repo"];
var skillName = /^[^\s./\\:*?"<>|\x00-\x1f][^/\\:*?"<>|\x00-\x1f]*$/u;
var peerAlias = /^[^\s:/\\\x00-\x1f\x7f]+$/u;
var reservedPeerAliases = /* @__PURE__ */ new Set(["__proto__", "prototype", "constructor", ".", ".."]);
var launchName = /^[a-z0-9][a-z0-9_-]*$/;
var roleId = /^[a-z0-9][a-z0-9_-]*\/[a-z0-9][a-z0-9_-]*$/;
function checkEnv(value, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${label}: expected an environment object`);
  const names2 = /* @__PURE__ */ new Set();
  for (const [name, v2] of Object.entries(value)) {
    const upper = name.toUpperCase();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) || names2.has(upper) || /^(?:BOTS_|HC_|HERDR_BOTS_|LD_|DYLD_|PI_CODING_AGENT_|(?:HOME|PATH|USERPROFILE|NODE_OPTIONS|NODE_PATH|CODEX_HOME|CLAUDE_CONFIG_DIR|GEMINI_HOME|XDG_CONFIG_HOME|__PROTO__)$)/.test(upper)) {
      throw new Error(`${label}: invalid, repeated or reserved variable "${name}"`);
    }
    if (typeof v2 !== "string" || v2.includes("\0")) throw new Error(`${label}.${name}: expected a string without NUL`);
    names2.add(upper);
  }
}
var managedFlags = /* @__PURE__ */ new Set([
  "--",
  "--cli",
  "--provider",
  "--model",
  "-m",
  "--thinking",
  "--effort",
  "--mode",
  "--sandbox",
  "-s",
  "--dangerously-skip-permissions",
  "--dangerously-bypass-approvals-and-sandbox",
  "--dangerously-bypass-hook-trust",
  "--approve",
  "--no-approve",
  "-na",
  "--ask-for-approval",
  "-a",
  "--full-auto",
  "--yolo",
  "--tools",
  "--exclude-tools",
  "--agent-dir",
  "--session",
  "--session-dir",
  "--session-id",
  "--resume",
  "--continue",
  "--fork",
  "--no-session",
  "--no-daemon",
  "--cd",
  "-C",
  "--add-dir",
  "--config",
  "-c",
  "--settings",
  "--append-system-prompt",
  "--prompt",
  "--print",
  "-p",
  "--no-context-files",
  "--no-skills",
  "--skill"
]);
function hasProtoKey(source, property) {
  const root2 = parseTree2(source);
  if (!root2 || root2.type !== "object" || !root2.children) return false;
  return root2.children.filter((child) => child.type === "property" && child.children?.[0]?.value === property).some((child) => {
    const node = child.children?.[1];
    return node?.type === "object" && Boolean(node.children?.some(
      (entry) => entry.type === "property" && entry.children?.[0]?.value === "__proto__"
    ));
  });
}
function parseConfig(file, content) {
  function invalid(key, reason) {
    throw new Error(`Invalid config (${file}) ${key}: ${reason}`);
  }
  function object(value, key) {
    if (!value || typeof value !== "object" || Array.isArray(value)) invalid(key, "expected an object");
    return value;
  }
  function settings(raw, prefix) {
    for (const [key, value] of Object.entries(raw)) {
      if (key === "trust") {
        if (value !== "inherit" && value !== "always" && value !== "never") {
          invalid(prefix + key, "expected inherit, always or never");
        }
        continue;
      }
      if (key === "board") {
        if (typeof value !== "boolean") invalid(prefix + key, "expected a boolean");
        continue;
      }
      if (key !== "skills" && key !== "context") invalid(prefix + key, "unknown setting");
      const section = prefix + key;
      for (const [scope, selection] of Object.entries(object(value, section))) {
        const field = `${section}.${scope}`;
        if (!scopes.some((name) => name === scope)) invalid(field, "expected cwd, bot or repo");
        if (typeof selection === "boolean") continue;
        if (key === "context") invalid(field, "expected a boolean");
        if (!Array.isArray(selection) || selection.some(
          (name) => typeof name !== "string" || !skillName.test(name) || name !== name.trim()
        )) invalid(field, "expected a boolean or a list of skill directory names");
      }
    }
    return raw;
  }
  function boardValue(key, read) {
    try {
      return read();
    } catch (error) {
      invalid(key, error instanceof Error ? error.message : String(error));
    }
  }
  function boardLayer(value, key) {
    const entry = object(value, key);
    const result = {};
    for (const [name, field] of Object.entries(entry)) {
      const at = `${key}.${name}`;
      if (name === "host") {
        result.host = boardValue(at, () => normalizeBoardHost(field));
      } else if (name === "port") {
        result.port = boardValue(at, () => normalizeBoardPort(field));
      } else if (name === "publicUrl") {
        result.publicUrl = boardValue(at, () => normalizeBoardPublicUrl(field));
      } else {
        invalid(at, "unknown setting");
      }
    }
    return result;
  }
  function launchRef(value, key) {
    if (typeof value !== "string") return launch(value, key);
    if (!launchName.test(value)) invalid(key, "expected a launch name");
    return value;
  }
  function launch(value, key) {
    const entry = object(value, key);
    if (typeof entry.cli !== "string" || !entry.cli.trim()) invalid(key, 'missing "cli"');
    for (const [name, field] of Object.entries(entry)) {
      const at = `${key}.${name}`;
      if (name === "fallback") {
        if (!Array.isArray(field)) invalid(at, "expected an array");
        field.forEach((item, i) => launchRef(item, `${at}[${i}]`));
      } else if (name === "env") {
        checkEnv(field, `Invalid config (${file}) ${at}`);
      } else if (name === "args") {
        if (!Array.isArray(field) || field.some((v2) => typeof v2 !== "string" || v2.includes("\0"))) {
          invalid(at, "expected an array of argument strings");
        }
        for (const arg of field) {
          const flag = arg.split("=", 1)[0];
          if (managedFlags.has(flag) || /^-[acCmps].+/.test(flag)) invalid(at, `managed argument "${flag}"`);
        }
      } else if (name === "command") {
        if (typeof field !== "string" || !field.trim() || /[\r\n\0]/.test(field)) invalid(at, "expected an executable name or path");
      } else if (!["cli", "provider", "model", "thinking"].includes(name)) {
        invalid(at, "unknown launch setting");
      } else if ((name === "cli" || field !== null) && (typeof field !== "string" || field.includes("\0"))) {
        invalid(at, "expected a string");
      }
    }
    return entry;
  }
  function override(raw, key) {
    const { launch: binding, ...rest } = raw;
    const result = settings(rest, key + ".");
    if (binding !== void 0) result.launch = launchRef(binding, key + ".launch");
    return result;
  }
  const source = content === void 0 ? readFileSync4(file, "utf8") : content;
  const input = parseJsonc(source, file);
  const { $schema, extends: parents, launches, bots, roles, defaults, trustedRoots: trustedRoots2, peers, board, ...unknown } = object(input, "root");
  if ($schema !== void 0 && typeof $schema !== "string") invalid("$schema", "expected a string");
  const doc = {};
  if (trustedRoots2 !== void 0) {
    if (!Array.isArray(trustedRoots2) || trustedRoots2.some(
      (root2) => typeof root2 !== "string" || !root2.trim() || root2 !== root2.trim() || root2.includes("\0")
    )) invalid("trustedRoots", "expected a list of non-empty directory paths");
    doc.trustedRoots = trustedRoots2;
  }
  if (board !== void 0) {
    if (hasProtoKey(source, "board")) invalid("board.__proto__", "reserved property");
    doc.board = boardLayer(board, "board");
  }
  if (peers !== void 0) {
    const entries = object(peers, "peers");
    const resolved = {};
    if (hasProtoKey(source, "peers")) invalid("peers.__proto__", "invalid peer alias");
    for (const [alias, target2] of Object.entries(entries)) {
      const field = "peers." + alias;
      if (!peerAlias.test(alias) || reservedPeerAliases.has(alias)) invalid(field, "invalid peer alias");
      if (typeof target2 !== "string" || !target2.trim() || target2.includes("\0")) {
        invalid(field, "expected a non-empty path string without NUL");
      }
      resolved[alias] = target2;
    }
    doc.peers = resolved;
  }
  for (const key of Object.keys(unknown)) invalid(key, "unknown setting");
  if (parents !== void 0) {
    for (const path2 of Array.isArray(parents) ? parents : [parents]) {
      if (typeof path2 !== "string" || !path2.trim()) invalid("extends", "expected non-empty file paths");
    }
    doc.extends = parents;
  }
  if (launches !== void 0) {
    doc.launches = Object.fromEntries(Object.entries(object(launches, "launches")).map(([key, value]) => {
      if (!launchName.test(key)) invalid("launches." + key, "invalid launch name");
      return [key, launch(value, "launches." + key)];
    }));
  }
  if (defaults !== void 0) doc.defaults = override(object(defaults, "defaults"), "defaults");
  if (bots !== void 0) {
    doc.bots = Object.fromEntries(Object.entries(object(bots, "bots")).map(([key, value]) => {
      const field = "bots." + key;
      return [key, override(object(value, field), field)];
    }));
  }
  if (roles !== void 0) {
    doc.roles = Object.fromEntries(Object.entries(object(roles, "roles")).map(([id, value]) => {
      const field = "roles." + id;
      if (!roleId.test(id)) invalid(field, "expected team/role");
      const { bot, ...rest } = object(value, field);
      const entry = override(rest, field);
      if (bot !== void 0) {
        if (typeof bot !== "string" || !bot.trim()) invalid(field + ".bot", "expected a bot reference");
        entry.bot = bot;
      }
      return [id, entry];
    }));
  }
  return doc;
}
function collect(file, layers, visiting = /* @__PURE__ */ new Set(), content) {
  if (visiting.has(file)) throw new Error(`Circular "extends" detected in config: ${file}`);
  visiting.add(file);
  const doc = parseConfig(file, content);
  const parents = doc.extends ?? [];
  for (const spec of Array.isArray(parents) ? parents : [parents]) {
    const path2 = resolve4(dirname4(file), expandTilde(spec.trim()));
    if (!existsSync4(path2)) throw new Error(`Config file not found: ${path2} (extended by ${file})`);
    collect(path2, layers, visiting);
  }
  visiting.delete(file);
  layers.push({ ...doc, file });
}
function loadConfig(homeOpts, candidate) {
  const { localConfigFile: file } = resolveBotsPaths(homeOpts);
  const layers = [];
  if (candidate !== void 0 || existsSync4(file)) collect(file, layers, /* @__PURE__ */ new Set(), candidate);
  return { file, layers, ...collectLaunches(layers) };
}
function resolveBoardConfig(config) {
  const result = {};
  for (const layer of config.layers) {
    const entry = layer.board;
    if (!entry) continue;
    if (Object.hasOwn(entry, "host")) result.host = entry.host;
    if (Object.hasOwn(entry, "port")) result.port = entry.port;
    if (Object.hasOwn(entry, "publicUrl")) result.publicUrl = entry.publicUrl;
  }
  return result;
}
function roleOverrides(config, { team, role }) {
  return config.layers.flatMap((layer) => {
    const entry = layer.roles?.[team + "/" + role];
    return entry ? [{ entry, file: layer.file, key: `roles.${team}/${role}` }] : [];
  });
}
function trustedRoots(config) {
  const layer = [...config.layers].reverse().find((layer2) => layer2.trustedRoots !== void 0);
  return {
    file: layer?.file,
    paths: layer?.trustedRoots?.map((root2) => resolve4(dirname4(layer.file), expandTilde(root2))) ?? []
  };
}
function resolveSettings(config, bot, ref, cwd, role) {
  const context = { cwd: bot.inheritCwdContext, bot: true, repo: true };
  const skills = {
    cwd: bot.inheritCwdContext && !isInsideBotsHome(cwd, bot.home),
    bot: true,
    repo: true
  };
  const sources = {};
  let trust = "inherit";
  let board = bot.board;
  const roots = trustedRoots(config);
  if (roots.file) sources.trustedRoots = { file: roots.file, key: "trustedRoots" };
  const overrides = [
    ...config.layers.map((layer) => ({ entry: layer.defaults, file: layer.file, key: "defaults" })),
    ...config.layers.map((layer) => ({ entry: layer.bots?.[ref], file: layer.file, key: `bots.${ref}` })),
    ...role ? roleOverrides(config, role) : []
  ];
  for (const { entry, file, key: prefix } of overrides) {
    if (!entry) continue;
    if (entry.trust !== void 0) {
      trust = entry.trust;
      sources.trust = { file, key: `${prefix}.trust` };
    }
    if (entry.board !== void 0) {
      board = entry.board;
      sources.board = { file, key: `${prefix}.board` };
    }
    for (const scope of scopes) {
      for (const key of ["context", "skills"]) {
        if (entry[key]?.[scope] === void 0) continue;
        const field = `${key}.${scope}`;
        sources[field] = { file, key: `${prefix}.${field}` };
      }
    }
    Object.assign(context, entry.context);
    Object.assign(skills, entry.skills);
  }
  return { chain: config.layers.map((layer) => layer.file), context, skills, trust, board, trustedRoots: roots.paths, sources };
}

// src/core/board-config.ts
function parseEnvPort(raw) {
  if (raw === void 0) return void 0;
  const value = raw.trim();
  if (!value || !/^\d+$/.test(value)) return void 0;
  try {
    return normalizeBoardPort(Number(value));
  } catch {
    return void 0;
  }
}
function resolveBoardSettings(options = {}) {
  const env = options.env ?? process.env;
  const config = options.config ?? (options.home !== void 0 ? loadConfig(options.home) : void 0);
  const workspace = config ? resolveBoardConfig(config) : {};
  let host = workspace.host ?? DEFAULT_BOARD_HOST;
  let port = workspace.port ?? DEFAULT_BOARD_PORT;
  let publicUrl = workspace.publicUrl ?? null;
  const envHost = env.BOTS_BOARD_HOST;
  if (envHost !== void 0 && envHost !== "") {
    host = readBoardHost(envHost, "BOTS_BOARD_HOST");
  }
  const envPort = parseEnvPort(env.BOTS_BOARD_PORT);
  if (envPort !== void 0) port = envPort;
  const envPublicUrl = env.BOTS_BOARD_PUBLIC_URL;
  if (envPublicUrl !== void 0 && envPublicUrl !== "") {
    publicUrl = readBoardPublicUrl(envPublicUrl, "BOTS_BOARD_PUBLIC_URL");
  }
  if (options.host !== void 0) host = readBoardHost(options.host, "--host");
  if (options.port !== void 0) port = readBoardPort(options.port, "--port");
  if (options.publicUrlSpecified || options.publicUrl !== void 0) {
    publicUrl = options.publicUrl === null || options.publicUrl === void 0 ? null : readBoardPublicUrl(options.publicUrl, "--public-url");
  }
  return { host: options.resolveHost === false ? host : resolveBoardHost(host), port, publicUrl };
}

// src/core/board.ts
var BOARD_TERMINAL_NAME = "bots-board";
var BOARD_PREVIEW_LIMIT = 256 * 1024;
function defaultBoardPort(env = process.env) {
  const raw = env.BOTS_BOARD_PORT;
  if (typeof raw !== "string" || !raw.trim()) return DEFAULT_BOARD_PORT;
  const value = Number(raw.trim());
  return Number.isInteger(value) && value >= 1 && value <= 65535 ? value : DEFAULT_BOARD_PORT;
}
function boardPaths(home) {
  const dir = join5(resolve5(home), ".herdr-bots", "runtime", "board");
  return {
    dir,
    itemsDir: join5(dir, "items"),
    serverFile: join5(dir, "server.json"),
    lockFile: join5(dir, "start.lock"),
    workspacesFile: join5(dir, "workspaces.json")
  };
}
function boardItemFile(home, id) {
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(id)) throw new Error(`Invalid board item id "${id}"`);
  return join5(boardPaths(home).itemsDir, `${id}.json`);
}
function boardItemDeliveryLock(home, id) {
  return join5(boardPaths(home).itemsDir, `${id}.deliver.lock`);
}
function atomicWriteJson(file, value, mode = 384) {
  mkdirSync2(dirname5(file), { recursive: true, mode: 448 });
  const temp = `${file}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  try {
    writeFileSync2(temp, `${JSON.stringify(value, null, 2)}
`, { encoding: "utf8", flag: "wx", mode });
    if (process.platform !== "win32") chmodSync(temp, mode);
    renameSync(temp, file);
    if (process.platform !== "win32") chmodSync(file, mode);
  } finally {
    rmSync(temp, { force: true });
  }
}
function readJsonFile(file) {
  try {
    if (!existsSync5(file)) return null;
    return JSON.parse(readFileSync5(file, "utf8"));
  } catch {
    return null;
  }
}
function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
function isDirectory(path2) {
  try {
    return statSync3(path2).isDirectory();
  } catch {
    return false;
  }
}
function canonicalPath(path2) {
  try {
    return realpathSync3(path2);
  } catch {
    return resolve5(path2);
  }
}
function sameBoardHome(a, b3) {
  return canonicalPath(a) === canonicalPath(b3);
}
function isInsideDir2(target2, baseDir) {
  const rel = relative3(canonicalPath(baseDir), canonicalPath(target2));
  return rel === "" || !rel.startsWith("..") && !rel.startsWith(`..${sep}`);
}
function readBoardServerInfo(home) {
  const raw = readJsonFile(boardPaths(home).serverFile);
  if (!raw || typeof raw.token !== "string" || typeof raw.pid !== "number" || typeof raw.host !== "string" || typeof raw.port !== "number" || typeof raw.home !== "string" || typeof raw.startedAt !== "string") {
    return null;
  }
  return {
    token: raw.token,
    pid: raw.pid,
    host: raw.host,
    port: raw.port,
    home: raw.home,
    publicUrl: typeof raw.publicUrl === "string" && raw.publicUrl ? raw.publicUrl : null,
    startedAt: raw.startedAt,
    url: typeof raw.url === "string" ? raw.url : baseUrlFor(raw.host, raw.port, typeof raw.publicUrl === "string" && raw.publicUrl ? raw.publicUrl : null)
  };
}
function baseUrlFor(host, port, publicUrl = null) {
  if (publicUrl) return publicUrl.replace(/\/+$/, "");
  const displayHost2 = host === "0.0.0.0" || host === "::" ? "127.0.0.1" : host;
  const normalized = displayHost2.includes(":") && !displayHost2.startsWith("[") ? `[${displayHost2}]` : displayHost2;
  return `http://${normalized}:${port}`;
}
function tokenUrlFor(info, id) {
  const base = info.publicUrl ? info.publicUrl.replace(/\/+$/, "") : baseUrlFor(info.host, info.port);
  const frag = id ? `#item=${encodeURIComponent(id)}` : "";
  return `${base}/?token=${encodeURIComponent(info.token)}${frag}`;
}
function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
}
function healthMatches(data, info) {
  if (!isRecord(data)) return false;
  return data.ok === true && data.pid === info.pid && typeof data.home === "string" && sameBoardHome(data.home, info.home) && data.port === info.port;
}
async function fetchBoardHealth(host, port, timeoutMs) {
  try {
    const response = await fetch(`http://${displayHost(host)}:${port}/api/health`, {
      signal: AbortSignal.timeout(timeoutMs)
    });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}
function displayHost(host) {
  const display = host === "0.0.0.0" || host === "::" ? "127.0.0.1" : host;
  return display.includes(":") && !display.startsWith("[") ? `[${display}]` : display;
}
function fetchBoardHealthSync(host, port, timeoutMs) {
  const script = [
    "const url = process.argv[1];",
    "const controller = new AbortController();",
    "const timer = setTimeout(() => controller.abort(), Number(process.argv[2]));",
    "fetch(url, { signal: controller.signal }).then(async r => { clearTimeout(timer);",
    "  if (!r.ok) process.exit(1);",
    "  const data = await r.json(); process.stdout.write(JSON.stringify(data));",
    "}).catch(() => process.exit(1));"
  ].join("\n");
  const res = spawnSync2(process.execPath, [
    "-e",
    script,
    `http://${displayHost(host)}:${port}/api/health`,
    String(timeoutMs)
  ], {
    encoding: "utf8",
    timeout: timeoutMs + 1e3,
    stdio: ["ignore", "pipe", "ignore"]
  });
  if (res.status !== 0 || !res.stdout) return null;
  try {
    return JSON.parse(res.stdout);
  } catch {
    return null;
  }
}
async function probeBoardHealth(info, timeoutMs = 1500) {
  return healthMatches(await fetchBoardHealth(info.host, info.port, timeoutMs), info);
}
function probeBoardHealthSync(info, timeoutMs = 2e3) {
  return healthMatches(fetchBoardHealthSync(info.host, info.port, timeoutMs), info);
}
function hcRun(args, options = {}) {
  return spawnSync2("hc", args, {
    encoding: "utf8",
    env: options.env ?? process.env,
    timeout: options.timeout ?? 1e4,
    stdio: ["ignore", "pipe", "pipe"]
  });
}
function hcAvailable(options = {}) {
  const res = hcRun(["--version"], { ...options, timeout: 2e3 });
  return !res.error && res.status === 0;
}
function parseHcJson(stdout) {
  try {
    return JSON.parse(stdout);
  } catch {
    return null;
  }
}
function parseTerminalList(output) {
  const parsed = parseHcJson(output);
  if (!parsed || !Array.isArray(parsed.terminals)) return null;
  return parsed.terminals.filter(isRecord);
}
function hcBoardTerminals(options = {}) {
  const res = hcRun(["ls", "--label", "kind=board", "--json"], options);
  if (res.error || res.status !== 0) return null;
  return parseTerminalList(res.stdout);
}
function hcGetTerminal(id, options = {}) {
  if (!/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(id)) return null;
  const res = hcRun(["get", id, "--json"], options);
  if (res.error || res.status !== 0) return null;
  const parsed = parseHcJson(res.stdout);
  return isRecord(parsed) ? parsed : null;
}
function discoveryHosts(host) {
  const literal = resolveBoardHost(host);
  const display = literal === "0.0.0.0" || literal === "::" ? "127.0.0.1" : literal;
  return display === "127.0.0.1" ? ["127.0.0.1"] : [display, "127.0.0.1"];
}
function discoveryPort(options) {
  return options.port ?? defaultBoardPort(options.env);
}
function discoveryHost(options) {
  return options.host ?? DEFAULT_BOARD_HOST;
}
function resolveDiscoveryOptions(home, options) {
  if (options.host !== void 0 && options.port !== void 0) return options;
  const env = options.env ?? process.env;
  const resolved = resolveBoardSettings({
    home,
    env,
    host: options.host,
    port: options.port,
    publicUrl: options.publicUrl,
    publicUrlSpecified: options.publicUrl !== void 0
  });
  return { ...options, host: resolved.host, port: resolved.port, publicUrl: resolved.publicUrl };
}
function discoverViaDefaultPortSync(options = {}) {
  const port = discoveryPort(options);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) return null;
  for (const host of discoveryHosts(discoveryHost(options))) {
    const data = fetchBoardHealthSync(host, port, 800);
    if (!isRecord(data) || data.ok !== true || typeof data.home !== "string") continue;
    const info = readBoardServerInfo(data.home);
    if (!info || !healthMatches(data, info) || !probeBoardHealthSync(info, 1e3)) continue;
    return { running: true, info, source: "port", hcTerminal: null };
  }
  return null;
}
async function discoverViaDefaultPort(options = {}) {
  const port = discoveryPort(options);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) return null;
  for (const host of discoveryHosts(discoveryHost(options))) {
    const data = await fetchBoardHealth(host, port, 800);
    if (!isRecord(data) || data.ok !== true || typeof data.home !== "string") continue;
    const info = readBoardServerInfo(data.home);
    if (!info || !healthMatches(data, info) || !await probeBoardHealth(info, 1e3)) continue;
    return { running: true, info, source: "port", hcTerminal: null };
  }
  return null;
}
function discoverBoardSync(home, options = {}) {
  options = resolveDiscoveryOptions(home, options);
  const paths = boardPaths(home);
  const local = readBoardServerInfo(home);
  if (local && probeBoardHealthSync(local)) {
    return { running: true, info: local, source: "workspace", hcTerminal: null };
  }
  const stale = local ? paths.serverFile : null;
  const terminals = hcBoardTerminals(options);
  if (terminals) {
    for (const terminal of terminals) {
      const address = String(terminal.address ?? "");
      if (!address || address.includes("/") || terminal.state === "finished") continue;
      const detail = hcGetTerminal(address, options);
      const labels = isRecord(detail?.labels) ? detail.labels : isRecord(terminal.labels) ? terminal.labels : {};
      if (labels.kind !== "board" || typeof labels.board_home !== "string") continue;
      const info = readBoardServerInfo(labels.board_home);
      if (!info) continue;
      if (probeBoardHealthSync(info)) {
        return { running: true, info, source: "hc", hcTerminal: address, staleServerFile: stale };
      }
    }
  }
  const portDiscovery = discoverViaDefaultPortSync(options);
  if (portDiscovery) return { ...portDiscovery, staleServerFile: stale };
  return { running: false, staleServerFile: stale, hcTerminal: null };
}
async function discoverBoard(home, options = {}) {
  options = resolveDiscoveryOptions(home, options);
  const paths = boardPaths(home);
  const local = readBoardServerInfo(home);
  if (local && await probeBoardHealth(local)) {
    return { running: true, info: local, source: "workspace", hcTerminal: null };
  }
  const stale = local ? paths.serverFile : null;
  const terminals = hcBoardTerminals(options);
  if (terminals) {
    for (const terminal of terminals) {
      const address = String(terminal.address ?? "");
      if (!address || address.includes("/") || terminal.state === "finished") continue;
      const detail = hcGetTerminal(address, options);
      const labels = isRecord(detail?.labels) ? detail.labels : isRecord(terminal.labels) ? terminal.labels : {};
      if (labels.kind !== "board" || typeof labels.board_home !== "string") continue;
      const info = readBoardServerInfo(labels.board_home);
      if (!info) continue;
      if (await probeBoardHealth(info)) {
        return { running: true, info, source: "hc", hcTerminal: address, staleServerFile: stale };
      }
    }
  }
  const portDiscovery = await discoverViaDefaultPort(options);
  if (portDiscovery) return { ...portDiscovery, staleServerFile: stale };
  return { running: false, staleServerFile: stale, hcTerminal: null };
}
function detectHerdrTabId(env = process.env) {
  const terminalId = env.HC_TERMINAL_ID;
  if (!terminalId || terminalId.includes("/")) return null;
  const detail = hcGetTerminal(terminalId, { env, timeout: 2500 });
  const labels = isRecord(detail?.labels) ? detail.labels : {};
  const tab = labels["herdr.tab"];
  return typeof tab === "string" && tab.trim() !== "" ? terminalId : null;
}
function findBoardHcTerminal(info, options = {}) {
  const terminals = hcBoardTerminals(options);
  if (!terminals) return null;
  for (const terminal of terminals) {
    const address = String(terminal.address ?? "");
    if (!address || address.includes("/") || terminal.state === "finished") continue;
    const detail = hcGetTerminal(address, options);
    const labels = isRecord(detail?.labels) ? detail.labels : isRecord(terminal.labels) ? terminal.labels : {};
    if (labels.kind === "board" && typeof labels.board_home === "string" && sameBoardHome(labels.board_home, info.home)) {
      return address;
    }
  }
  return null;
}
async function postBoardJson(info, method, path2, body, timeoutMs = 4e3) {
  try {
    const response = await fetch(`${baseUrlFor(info.host, info.port)}${path2}`, {
      method,
      headers: {
        Authorization: `Bearer ${info.token}`,
        ...body !== void 0 ? { "Content-Type": "application/json" } : {}
      },
      body: body !== void 0 ? JSON.stringify(body) : void 0,
      signal: AbortSignal.timeout(timeoutMs)
    });
    const text = await response.text();
    let data;
    try {
      data = text ? JSON.parse(text) : void 0;
    } catch {
      data = text;
    }
    return { ok: response.ok, status: response.status, data };
  } catch (error) {
    return { ok: false, status: 0, error: error instanceof Error ? error.message : String(error) };
  }
}
function postBoardJsonSync(info, method, path2, body, timeoutMs = 4e3) {
  const script = [
    "const [method, url, body] = process.argv.slice(1, 4);",
    "const token = process.env.BOTS_BOARD_REQUEST_TOKEN || '';",
    "fetch(url, { method, headers: { Authorization: 'Bearer ' + token, ...(body !== '-' ? { 'Content-Type': 'application/json' } : {}) },",
    "  body: body !== '-' ? body : undefined, signal: AbortSignal.timeout(Number(process.argv[4])) })",
    "  .then(async r => { const text = await r.text(); process.stdout.write(JSON.stringify({ status: r.status, ok: r.ok, text })); })",
    "  .catch(err => { process.stdout.write(JSON.stringify({ status: 0, ok: false, error: String(err) })); });"
  ].join("\n");
  const res = spawnSync2(process.execPath, [
    "-e",
    script,
    method,
    `${baseUrlFor(info.host, info.port)}${path2}`,
    body === void 0 ? "-" : JSON.stringify(body),
    String(timeoutMs)
  ], {
    encoding: "utf8",
    timeout: timeoutMs + 1500,
    env: { ...process.env, BOTS_BOARD_REQUEST_TOKEN: info.token },
    stdio: ["ignore", "pipe", "ignore"]
  });
  if (res.status !== 0 || !res.stdout) return { ok: false, status: 0, error: "request failed" };
  try {
    const parsed = JSON.parse(res.stdout);
    let data;
    if (parsed.text) {
      try {
        data = JSON.parse(parsed.text);
      } catch {
        data = parsed.text;
      }
    }
    return { ok: parsed.ok, status: parsed.status, data, error: parsed.error };
  } catch {
    return { ok: false, status: 0, error: "invalid response" };
  }
}
var FIELD_TYPES = /* @__PURE__ */ new Set(["text", "textarea", "select", "multiselect", "boolean"]);
var FIELD_NAME = /^[A-Za-z_][A-Za-z0-9_-]*$/;
function normalizeField(raw, where) {
  if (!isRecord(raw)) throw new Error(`${where}: expected a field object`);
  const allowed = /* @__PURE__ */ new Set(["name", "type", "label", "required", "options", "defaultValue", "default"]);
  const extra = Object.keys(raw).find((key) => !allowed.has(key));
  if (extra) throw new Error(`${where}: unknown property "${extra}"`);
  const name = raw.name;
  const type = raw.type;
  if (typeof name !== "string" || !FIELD_NAME.test(name)) throw new Error(`${where}: invalid field name "${String(name)}"`);
  if (typeof type !== "string" || !FIELD_TYPES.has(type)) {
    throw new Error(`${where}: unsupported field type "${String(type)}"`);
  }
  const label = typeof raw.label === "string" && raw.label.trim() ? raw.label.trim() : name;
  if (raw.label !== void 0 && typeof raw.label !== "string") throw new Error(`${where}: label must be a string`);
  if (raw.required !== void 0 && typeof raw.required !== "boolean") throw new Error(`${where}: required must be boolean`);
  let options;
  if (raw.options !== void 0) {
    if (!Array.isArray(raw.options) || raw.options.some((option) => typeof option !== "string" || !option.trim())) {
      throw new Error(`${where}: options must be a list of non-empty strings`);
    }
    options = [...new Set(raw.options.map((option) => option.trim()))];
  }
  if ((type === "select" || type === "multiselect") && (!options || options.length === 0)) {
    throw new Error(`${where}: ${type} requires options`);
  }
  if ((type === "text" || type === "textarea" || type === "boolean") && options) {
    throw new Error(`${where}: ${type} does not accept options`);
  }
  const field = {
    name,
    type,
    label,
    ...raw.required ? { required: true } : {},
    ...options ? { options } : {}
  };
  const defaultValueRaw = raw.defaultValue !== void 0 ? raw.defaultValue : raw.default;
  if (defaultValueRaw !== void 0) {
    field.defaultValue = normalizeFieldValue(field, defaultValueRaw, where);
  }
  return field;
}
function normalizeFieldValue(field, value, where) {
  if (field.type === "boolean") {
    if (typeof value !== "boolean") throw new Error(`${where}: default value must be boolean`);
    return value;
  }
  if (field.type === "multiselect") {
    const list = typeof value === "string" ? value.split(",").map((item) => item.trim()).filter(Boolean) : value;
    if (!Array.isArray(list) || list.some((item) => typeof item !== "string" || !field.options?.includes(item))) {
      throw new Error(`${where}: default value must select from options`);
    }
    return [...new Set(list)];
  }
  if (typeof value !== "string") throw new Error(`${where}: default value must be a string`);
  if (field.type === "select") {
    if (!field.options?.includes(value)) throw new Error(`${where}: default value must select from options`);
    return value;
  }
  return value;
}
function validateFields(fields2) {
  if (!Array.isArray(fields2)) throw new Error("Board fields must be an array");
  const result = [];
  const seen = /* @__PURE__ */ new Set();
  fields2.forEach((raw, index) => {
    const field = normalizeField(raw, `fields[${index}]`);
    if (seen.has(field.name)) throw new Error(`Duplicate board field "${field.name}"`);
    seen.add(field.name);
    result.push(field);
  });
  return result;
}
function normalizeSpecDefault(field, raw, where) {
  if (field.type === "boolean") {
    const lower = raw.trim().toLowerCase();
    if (lower === "true") return true;
    if (lower === "false") return false;
    throw new Error(`${where}: default value must be boolean (true or false)`);
  }
  return normalizeFieldValue(field, raw, where);
}
function parseFieldSpec(spec) {
  const text = spec.trim();
  if (!text) throw new Error("Empty --field specification");
  const first = text.indexOf(":");
  const second = first === -1 ? -1 : text.indexOf(":", first + 1);
  if (first <= 0 || second <= first + 1) {
    throw new Error(`Invalid --field "${spec}": expected name:type:label[:options][:required][:default=value]`);
  }
  const name = text.slice(0, first).trim();
  const type = text.slice(first + 1, second).trim();
  const rest = text.slice(second + 1);
  const tokens = rest.split(":");
  const label = tokens.shift() ?? "";
  if (!FIELD_NAME.test(name)) throw new Error(`Invalid --field name "${name}"`);
  if (!FIELD_TYPES.has(type)) {
    throw new Error(`Unsupported --field type "${type}" for "${name}" (use text, textarea, select, multiselect, boolean)`);
  }
  const field = { name, type, label: label.trim() || name };
  const needsOptions = field.type === "select" || field.type === "multiselect";
  let optionsSeen = false;
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i].trim();
    if (!token) continue;
    const lower = token.toLowerCase();
    if (lower === "required" || lower === "req") {
      field.required = true;
      continue;
    }
    if (lower.startsWith("default=")) {
      const remainder = [token.slice(token.indexOf("=") + 1), ...tokens.slice(i + 1)];
      while (remainder.length > 1 && /^(required|req)$/i.test(remainder[remainder.length - 1].trim())) {
        field.required = true;
        remainder.pop();
      }
      field.defaultValue = normalizeSpecDefault(field, remainder.join(":"), `--field ${name}`);
      break;
    }
    if (needsOptions && !optionsSeen) {
      const options = token.split(",").map((item) => item.trim()).filter(Boolean);
      if (options.length === 0) throw new Error(`--field ${name}: expected options after label`);
      field.options = [...new Set(options)];
      optionsSeen = true;
      continue;
    }
    throw new Error(`Invalid --field token "${token}" for "${name}"`);
  }
  if (needsOptions && !field.options?.length) {
    throw new Error(`--field ${name}: ${field.type} requires options (name:type:label:opt1,opt2)`);
  }
  return field;
}
function validateAnswers(fields2, rawAnswers) {
  if (!isRecord(rawAnswers)) throw new Error("Answers must be a JSON object");
  const byName = new Map(fields2.map((field) => [field.name, field]));
  for (const key of Object.keys(rawAnswers)) {
    if (!byName.has(key)) throw new Error(`Unknown answer field "${key}"`);
  }
  const normalized = {};
  for (const field of fields2) {
    let value = rawAnswers[field.name];
    if (value === void 0 && field.defaultValue !== void 0) value = field.defaultValue;
    const empty = value === void 0 || value === null || typeof value === "string" && value.trim() === "" || Array.isArray(value) && value.length === 0;
    if (empty) {
      if (field.required) throw new Error(`Missing required field "${field.label}" (${field.name})`);
      if (value !== void 0 && value !== null) normalized[field.name] = value;
      continue;
    }
    if (field.type === "boolean") {
      if (typeof value !== "boolean") throw new Error(`Field "${field.name}" expects a boolean`);
      normalized[field.name] = value;
    } else if (field.type === "text" || field.type === "textarea") {
      if (typeof value !== "string") throw new Error(`Field "${field.name}" expects a string`);
      normalized[field.name] = value;
    } else if (field.type === "select") {
      if (typeof value !== "string" || !field.options?.includes(value)) {
        throw new Error(`Field "${field.name}" expects one of: ${field.options?.join(", ")}`);
      }
      normalized[field.name] = value;
    } else {
      if (!Array.isArray(value) || value.some((item) => typeof item !== "string" || !field.options?.includes(item))) {
        throw new Error(`Field "${field.name}" expects a list from: ${field.options?.join(", ")}`);
      }
      normalized[field.name] = [...new Set(value)];
    }
  }
  return normalized;
}
function coerceAnswerValue(field, raw) {
  if (field.type === "boolean") {
    if (raw === "true") return true;
    if (raw === "false") return false;
    throw new Error(`Field "${field.name}" expects true or false`);
  }
  if (field.type === "multiselect") {
    return raw.trim() === "" ? [] : raw.split(",").map((item) => item.trim()).filter(Boolean);
  }
  return raw;
}
function answersFromPairs(fields2, pairs) {
  const byName = new Map(fields2.map((field) => [field.name, field]));
  const answers = {};
  for (const pair of pairs) {
    const index = pair.indexOf("=");
    if (index <= 0) throw new Error(`Invalid --answer "${pair}": expected field=value`);
    const name = pair.slice(0, index).trim();
    const raw = pair.slice(index + 1);
    const field = byName.get(name);
    if (!field) throw new Error(`Unknown answer field "${name}"`);
    answers[name] = coerceAnswerValue(field, raw);
  }
  return answers;
}
function parseSpecFields(value) {
  if (value === void 0) return [];
  return validateFields(value);
}
function canonicalizeFiles(files, cwd = process.cwd()) {
  if (files === void 0) return [];
  if (!Array.isArray(files)) throw new Error("files must be an array of paths");
  const result = [];
  for (const item of files) {
    if (typeof item !== "string" || !item.trim() || item.includes("\0")) {
      throw new Error("file paths must be non-empty strings");
    }
    const abs = resolve5(cwd, item);
    let real;
    try {
      real = realpathSync3(abs);
    } catch {
      throw new Error(`File not found: ${item}`);
    }
    if (!statSync3(real).isFile()) throw new Error(`Not a regular file: ${item}`);
    if (!result.includes(real)) result.push(real);
  }
  return result;
}
function createBoardItem(options) {
  const home = resolve5(options.home);
  const title = options.title?.trim();
  if (!title) throw new Error("Board item title is required");
  const fields2 = validateFields(options.fields ?? []);
  const files = canonicalizeFiles(options.files ?? [], options.cwd ?? process.cwd());
  const env = options.env ?? process.env;
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const id = `q-${Date.now().toString(36)}-${randomBytes(4).toString("hex")}`;
  const replyTo = options.replyTo?.trim() || null;
  const item = {
    id,
    home,
    title,
    summary: options.summary ?? "",
    scope: options.scope?.trim() || null,
    replyTo,
    bot: env.BOTS_CURRENT_BOT ?? null,
    team: env.BOTS_CURRENT_TEAM ?? null,
    role: env.BOTS_CURRENT_ROLE ?? null,
    runId: env.BOTS_TEAM_RUN_ID ?? null,
    status: "open",
    fields: fields2,
    files,
    createdAt: now,
    delivery: {
      status: "pending",
      target: replyTo,
      attempts: 0
    }
  };
  atomicWriteJson(boardItemFile(home, id), item, 384);
  return item;
}
function listBoardItems(home) {
  const dir = boardPaths(home).itemsDir;
  if (!isDirectory(dir)) return [];
  const items = [];
  for (const entry of readdirSync3(dir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".json")) continue;
    const parsed = readJsonFile(join5(dir, entry.name));
    if (!parsed || typeof parsed.id !== "string" || typeof parsed.title !== "string") continue;
    items.push(parsed);
  }
  return items.sort((a, b3) => b3.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b3.id));
}
function readBoardItem(home, id) {
  const file = boardItemFile(home, id);
  const parsed = readJsonFile(file);
  if (!parsed || typeof parsed.id !== "string") throw new Error(`Board item not found: ${id}`);
  return parsed;
}
function writeBoardItem(home, item) {
  const next = { ...item, updatedAt: (/* @__PURE__ */ new Date()).toISOString() };
  atomicWriteJson(boardItemFile(home, next.id), next, 384);
  return next;
}
function formatAnswerValue(value) {
  if (Array.isArray(value)) return value.map((item) => formatAnswerValue(item)).join(", ");
  if (typeof value === "boolean") return value ? "true" : "false";
  return String(value ?? "").replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/\|/g, "\\|");
}
function formatBoardReply(item) {
  const answers = item.answers ?? {};
  const rendered = item.fields.filter((field) => Object.hasOwn(answers, field.name)).map((field) => `${field.name}=${formatAnswerValue(answers[field.name])}`);
  const parts = [
    `[BOARD_REPLY] id=${item.id} scope=${item.scope ?? "-"}`,
    item.title,
    ...rendered
  ];
  return parts.join(" | ");
}
function saveBoardAnswers(home, id, rawAnswers, options = {}) {
  const item = readBoardItem(home, id);
  const answers = validateAnswers(item.fields, rawAnswers);
  const now = (/* @__PURE__ */ new Date()).toISOString();
  const next = {
    ...item,
    status: "answered",
    answers,
    answeredAt: now,
    delivery: {
      status: options.noSend ? "pending" : "delivering",
      target: item.delivery?.target ?? item.replyTo ?? null,
      attempts: item.delivery?.attempts ?? 0
    }
  };
  return writeBoardItem(home, next);
}
function terminalReadiness(raw) {
  if (!raw) return { readiness: "missing" };
  if (raw.state !== "live") return { readiness: "exited", detail: String(raw.reason ?? raw.state ?? "finished") };
  const status = raw.status;
  const state = isRecord(status) ? String(status.state ?? "") : String(status ?? "");
  if (state === "working") return { readiness: "working" };
  if (state === "blocked" || state === "error") return { readiness: "blocked", detail: state };
  return { readiness: "idle" };
}
function acquireDeliveryLock(lockFile) {
  mkdirSync2(dirname5(lockFile), { recursive: true, mode: 448 });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      writeFileSync2(lockFile, JSON.stringify({
        pid: process.pid,
        at: Date.now()
      }), { encoding: "utf8", flag: "wx", mode: 384 });
      return () => rmSync(lockFile, { force: true });
    } catch (error) {
      if (error.code !== "EEXIST") return null;
      const holder = readJsonFile(lockFile);
      const stale = !holder || typeof holder.pid !== "number" || !isPidAlive(holder.pid) || Date.now() - Number(holder.at ?? 0) > 5 * 6e4;
      if (!stale) return null;
      rmSync(lockFile, { force: true });
    }
  }
  return null;
}
function tryDeliverBoardItem(home, id, options = {}) {
  const release = acquireDeliveryLock(boardItemDeliveryLock(home, id));
  if (!release) return readBoardItem(home, id);
  try {
    let item = readBoardItem(home, id);
    if (item.status !== "answered") return item;
    const previous = item.delivery ?? { status: "pending", target: null, attempts: 0 };
    const target2 = (options.target ?? previous.target ?? item.replyTo ?? "").trim();
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const failed = (error) => {
      item = writeBoardItem(home, {
        ...item,
        delivery: {
          status: "delivery_failed",
          target: target2 || null,
          attempts: (previous.attempts ?? 0) + 1,
          lastAttemptAt: now,
          error
        }
      });
      return item;
    };
    if (!target2) return failed("No reply target configured");
    if (options.hc === false) return failed("hc is not available");
    const raw = hcGetTerminal(target2, { env: options.env });
    const { readiness, detail } = terminalReadiness(raw);
    if (readiness === "working") {
      if (previous.status === "delivering" && previous.target === target2) return item;
      item = writeBoardItem(home, {
        ...item,
        delivery: {
          status: "delivering",
          target: target2,
          attempts: previous.attempts ?? 0,
          ...previous.lastAttemptAt ? { lastAttemptAt: previous.lastAttemptAt } : {}
        }
      });
      return item;
    }
    if (readiness === "blocked") return failed(`Terminal "${target2}" is ${detail ?? "blocked"}`);
    if (readiness === "exited") return failed(`Terminal "${target2}" is not live`);
    if (readiness === "missing") return failed(`Terminal "${target2}" not found`);
    const message = formatBoardReply(item);
    const sent = hcRun(["send", "--json", target2, message], { env: options.env, timeout: 15e3 });
    if (sent.error || sent.status !== 0) {
      const rawError = `${sent.stdout ?? ""}${sent.stderr ?? ""}`.trim();
      let messageError = rawError || (sent.error ? sent.error.message : `hc send exited with code ${sent.status}`);
      const parsed2 = parseHcJson(sent.stdout ?? "");
      if (parsed2 && isRecord(parsed2.error) && typeof parsed2.error.message === "string") {
        messageError = parsed2.error.message;
      }
      return failed(messageError);
    }
    const parsed = parseHcJson(sent.stdout ?? "");
    if (parsed && isRecord(parsed.error)) {
      const msg = typeof parsed.error.message === "string" ? parsed.error.message : "hc send failed";
      return failed(msg);
    }
    item = writeBoardItem(home, {
      ...item,
      delivery: {
        status: "delivered",
        target: target2,
        attempts: (previous.attempts ?? 0) + 1,
        lastAttemptAt: now,
        deliveredAt: now
      }
    });
    return item;
  } finally {
    release();
  }
}
function runDeliveryLoop(home, id, options = {}) {
  const timeoutMs = options.timeoutMs ?? Number(process.env.BOTS_BOARD_DELIVERY_TIMEOUT_MS ?? 10 * 6e4);
  const intervalMs = options.intervalMs ?? 1e3;
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    let item;
    try {
      item = tryDeliverBoardItem(home, id);
    } catch {
      return;
    }
    if (item.delivery.status !== "delivering") return;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, intervalMs);
  }
}
function cliEntryPath() {
  if (import.meta.url.endsWith(".mjs")) return join5(PACKAGE_ROOT, "bots.mjs");
  return join5(PACKAGE_ROOT, "dist", "entry.js");
}
function spawnDetachedDelivery(home, id) {
  const child = spawn(process.execPath, [cliEntryPath(), "--internal-board-deliver", resolve5(home), id], {
    detached: true,
    stdio: "ignore",
    env: process.env
  });
  child.unref();
}
function boardAssetsDir() {
  const bundled2 = join5(ASSETS_DIR, "board");
  if (existsSync5(bundled2)) return bundled2;
  const built = join5(PACKAGE_ROOT, "skills", "herdr-bots", "scripts", "assets", "board");
  return existsSync5(built) ? built : bundled2;
}
function readBoardAsset(name) {
  const safe = /* @__PURE__ */ new Set(["index.html", "app.js", "styles.css"]);
  if (!safe.has(name)) return null;
  try {
    return readFileSync5(join5(boardAssetsDir(), name), "utf8");
  } catch {
    return null;
  }
}

// src/core/board-service.ts
import { spawn as spawn4 } from "node:child_process";
import { existsSync as existsSync7, mkdirSync as mkdirSync4, readFileSync as readFileSync7, rmSync as rmSync3, writeFileSync as writeFileSync3 } from "node:fs";

// src/core/board-server.ts
import { randomBytes as randomBytes2, timingSafeEqual } from "node:crypto";
import { spawn as spawn3 } from "node:child_process";
import { existsSync as existsSync6, mkdirSync as mkdirSync3, readFileSync as readFileSync6, realpathSync as realpathSync4, rmSync as rmSync2, statSync as statSync4 } from "node:fs";
import { createServer } from "node:http";
import { createInterface } from "node:readline";
import { join as join6, resolve as resolve6 } from "node:path";

// src/core/board-hc-framed.ts
import { spawn as spawn2 } from "node:child_process";
import { EventEmitter as EventEmitter2 } from "node:events";
import { StringDecoder } from "node:string_decoder";
var HC_FRAME_DATA = 0;
var HC_FRAME_CREDIT = 1;
var HC_FRAME_CLOSE = 2;
var HC_FRAME_RESIZE = 3;
var HC_FRAME_HEADER_BYTES = 9;
function encodeHcFrame(channel, kind, payload = Buffer.alloc(0)) {
  if (!Number.isInteger(channel) || channel < 0 || channel > 4294967295) {
    throw new RangeError(`Invalid frame channel: ${String(channel)}`);
  }
  if (!Number.isInteger(kind) || kind < 0 || kind > 255) {
    throw new RangeError(`Invalid frame kind: ${String(kind)}`);
  }
  const body = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);
  const frame = Buffer.alloc(HC_FRAME_HEADER_BYTES + body.length);
  frame.writeUInt32LE(channel >>> 0, 0);
  frame.writeUInt8(kind & 255, 4);
  frame.writeUInt32LE(body.length >>> 0, 5);
  body.copy(frame, HC_FRAME_HEADER_BYTES);
  return frame;
}
function createHcFrameDecoder() {
  let pending = Buffer.alloc(0);
  return {
    push(chunk) {
      const incoming = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      pending = pending.length > 0 ? Buffer.concat([pending, incoming]) : Buffer.from(incoming);
      const frames = [];
      while (pending.length >= HC_FRAME_HEADER_BYTES) {
        const channel = pending.readUInt32LE(0);
        const kind = pending.readUInt8(4);
        const length = pending.readUInt32LE(5);
        if (pending.length < HC_FRAME_HEADER_BYTES + length) break;
        const payload = Buffer.from(pending.subarray(HC_FRAME_HEADER_BYTES, HC_FRAME_HEADER_BYTES + length));
        frames.push({ channel, kind, payload });
        pending = pending.subarray(HC_FRAME_HEADER_BYTES + length);
      }
      if (pending.length === 0) pending = Buffer.alloc(0);
      return frames;
    },
    pendingBytes() {
      return pending.length;
    }
  };
}
function encodeResizePayload(cols, rows) {
  if (!Number.isInteger(cols) || cols < 0 || cols > 65535) throw new RangeError(`Invalid resize cols: ${String(cols)}`);
  if (!Number.isInteger(rows) || rows < 0 || rows > 65535) throw new RangeError(`Invalid resize rows: ${String(rows)}`);
  const payload = Buffer.alloc(4);
  payload.writeUInt16LE(cols, 0);
  payload.writeUInt16LE(rows, 2);
  return payload;
}
function decodeResizePayload(payload) {
  const bytes = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);
  if (bytes.length < 4) return null;
  return { cols: bytes.readUInt16LE(0), rows: bytes.readUInt16LE(2) };
}
function encodeCreditPayload(consumedBytes) {
  if (!Number.isInteger(consumedBytes) || consumedBytes < 0 || consumedBytes > 4294967295) {
    throw new RangeError(`Invalid credit bytes: ${String(consumedBytes)}`);
  }
  const payload = Buffer.alloc(4);
  payload.writeUInt32LE(consumedBytes >>> 0, 0);
  return payload;
}
function errorFromUnknown(error) {
  return error instanceof Error ? error : new Error(String(error));
}
function describeRpcError(error) {
  if (error && typeof error === "object") {
    const record = error;
    const data = record.data && typeof record.data === "object" ? record.data : null;
    const kind = data && typeof data.kind === "string" ? data.kind : null;
    const message = typeof record.message === "string" ? record.message : null;
    if (kind && message && kind !== message) return `${kind}: ${message}`;
    return kind ?? message ?? JSON.stringify(error);
  }
  return String(error);
}
function positiveDimension(value, fallback) {
  const number = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(number) && number > 0 ? Math.floor(number) : fallback;
}
var HcFramedAttachSession = class extends EventEmitter2 {
  env;
  command;
  handshakeTimeoutMs;
  requestTimeoutMs;
  childProc = null;
  decoder = createHcFrameDecoder();
  lineBuffer = Buffer.alloc(0);
  stderrTail = "";
  framed = false;
  attachChannel = null;
  attachRequest = null;
  attachPromise = null;
  attachTimer = null;
  attachFailed = false;
  detached = false;
  remoteClosed = false;
  closeNotified = false;
  channelZeroText = "";
  channelZeroDecoder = new StringDecoder("utf8");
  eventQueue = [];
  flushScheduled = false;
  stdoutListener = null;
  stderrListener = null;
  terminatePromise = null;
  constructor(options = {}) {
    super();
    this.env = options.env ?? process.env;
    this.command = options.command?.trim() || "hc";
    this.handshakeTimeoutMs = Math.max(50, Math.floor(options.handshakeTimeoutMs ?? 4e3));
    this.requestTimeoutMs = Math.max(50, Math.floor(options.requestTimeoutMs ?? 5e3));
  }
  get child() {
    return this.childProc;
  }
  attach(request) {
    if (this.childProc) return Promise.reject(new Error("HcFramedAttachSession is already attached"));
    this.attachRequest = request;
    let child;
    try {
      child = spawn2(this.command, ["connect"], { env: this.env, stdio: ["pipe", "pipe", "pipe"] });
    } catch (error) {
      return Promise.reject(errorFromUnknown(error));
    }
    this.childProc = child;
    child.stdin?.on("error", () => {
    });
    this.stdoutListener = (chunk) => this.handleStdout(chunk);
    child.stdout?.on("data", this.stdoutListener);
    this.stderrListener = (chunk) => {
      this.stderrTail = `${this.stderrTail}${chunk.toString("utf8")}`.slice(-512);
    };
    child.stderr?.on("data", this.stderrListener);
    child.on("error", this.boundChildError);
    child.on("exit", this.boundChildExit);
    return new Promise((resolve15, reject) => {
      this.attachPromise = { resolve: resolve15, reject };
      this.armAttachTimer(this.handshakeTimeoutMs, "hc connect handshake timed out");
      const hello = { jsonrpc: "2.0", id: 1, method: "hello", params: { generation: 1, framed: true } };
      if (!this.writeRaw(`${JSON.stringify(hello)}
`)) {
        this.failAttach(new Error("hc connect stdin is unavailable"));
      }
    });
  }
  sendInput(data) {
    if (this.attachChannel === null || this.detached || this.remoteClosed) return false;
    return this.writeFrame(this.attachChannel, HC_FRAME_DATA, Buffer.isBuffer(data) ? data : Buffer.from(data));
  }
  sendResize(cols, rows) {
    if (this.attachChannel === null || this.detached || this.remoteClosed) return false;
    try {
      return this.writeFrame(this.attachChannel, HC_FRAME_RESIZE, encodeResizePayload(cols, rows));
    } catch {
      return false;
    }
  }
  detach() {
    if (this.attachChannel === null || this.detached) return false;
    this.detached = true;
    return this.writeFrame(this.attachChannel, HC_FRAME_CLOSE, Buffer.alloc(0));
  }
  kill(signal = "SIGTERM") {
    const child = this.childProc;
    if (!child || child.exitCode !== null || child.signalCode !== null) return;
    try {
      child.kill(signal);
    } catch {
    }
  }
  terminate(options = {}) {
    if (this.terminatePromise) return this.terminatePromise;
    const detachWaitMs = Math.max(0, Math.floor(options.detachWaitMs ?? 250));
    const killGraceMs = Math.max(0, Math.floor(options.killGraceMs ?? 500));
    const killWaitMs = Math.max(0, Math.floor(options.killWaitMs ?? 500));
    this.terminatePromise = this.terminateInternal(detachWaitMs, killGraceMs, killWaitMs);
    return this.terminatePromise;
  }
  async terminateInternal(detachWaitMs, killGraceMs, killWaitMs) {
    if (this.attachPromise) this.failAttach(new Error("hc connect session terminated"));
    this.clearAttachTimer();
    const proc = this.childProc;
    if (!proc || proc.pid === void 0 || proc.exitCode !== null || proc.signalCode !== null) {
      this.dispose();
      this.childProc = null;
      return;
    }
    const shouldDetach = this.attachChannel !== null && !this.detached && !this.remoteClosed;
    if (shouldDetach) {
      try {
        this.detach();
      } catch {
      }
    }
    let exited = false;
    const exitPromise = new Promise((resolveExit) => {
      const done = () => {
        exited = true;
        proc.removeListener("exit", done);
        proc.removeListener("error", done);
        resolveExit();
      };
      proc.once("exit", done);
      proc.once("error", done);
    });
    const wait = (ms) => new Promise((resolveWait) => {
      const timer = setTimeout(resolveWait, ms);
      timer.unref?.();
    });
    const hasExited = () => exited || proc.exitCode !== null || proc.signalCode !== null;
    if (shouldDetach && detachWaitMs > 0 && !hasExited()) {
      await Promise.race([exitPromise, wait(detachWaitMs)]);
    }
    if (!hasExited()) {
      try {
        proc.kill("SIGTERM");
      } catch {
      }
      if (killGraceMs > 0 && !hasExited()) await Promise.race([exitPromise, wait(killGraceMs)]);
    }
    if (!hasExited()) {
      try {
        proc.kill("SIGKILL");
      } catch {
      }
      if (killWaitMs > 0 && !hasExited()) await Promise.race([exitPromise, wait(killWaitMs)]);
    }
    this.dispose();
    this.childProc = null;
  }
  dispose() {
    this.clearAttachTimer();
    const child = this.childProc;
    if (!child) return;
    if (this.stdoutListener) child.stdout?.removeListener("data", this.stdoutListener);
    if (this.stderrListener) child.stderr?.removeListener("data", this.stderrListener);
    child.removeListener("error", this.boundChildError);
    child.removeListener("exit", this.boundChildExit);
    this.stdoutListener = null;
    this.stderrListener = null;
    try {
      child.stdin?.destroy();
    } catch {
    }
    try {
      child.stdout?.destroy();
    } catch {
    }
    try {
      child.stderr?.destroy();
    } catch {
    }
  }
  boundChildError = (error) => this.handleChildError(error);
  boundChildExit = (code, signal) => this.handleChildExit(code, signal);
  writeRaw(line) {
    const stdin = this.childProc?.stdin;
    if (!stdin || stdin.destroyed || stdin.writableEnded || !stdin.writable) return false;
    try {
      stdin.write(line);
      return true;
    } catch {
      return false;
    }
  }
  writeFrame(channel, kind, payload) {
    const stdin = this.childProc?.stdin;
    if (!stdin || stdin.destroyed || stdin.writableEnded || !stdin.writable) return false;
    try {
      stdin.write(encodeHcFrame(channel, kind, payload));
      return true;
    } catch {
      return false;
    }
  }
  armAttachTimer(timeoutMs, message) {
    this.clearAttachTimer();
    this.attachTimer = setTimeout(() => {
      this.attachTimer = null;
      this.failAttach(new Error(message));
    }, timeoutMs);
    this.attachTimer.unref?.();
  }
  clearAttachTimer() {
    if (!this.attachTimer) return;
    clearTimeout(this.attachTimer);
    this.attachTimer = null;
  }
  failAttach(error) {
    const pending = this.attachPromise;
    if (!pending) return;
    this.attachPromise = null;
    this.attachFailed = true;
    this.clearAttachTimer();
    pending.reject(error);
  }
  handleChildError(error) {
    if (this.attachPromise) {
      this.failAttach(error);
      return;
    }
    if (this.attachFailed) return;
    this.queueEvent("error", error);
    this.notifyClose({ graceful: false, code: null, signal: null });
  }
  handleChildExit(code, signal) {
    this.clearAttachTimer();
    if (this.attachPromise) {
      const suffix = this.stderrTail.trim();
      const detail = code !== null ? ` (code ${code})` : signal ? ` (${signal})` : "";
      this.failAttach(new Error(`hc connect exited before attach${detail}${suffix ? `: ${suffix}` : ""}`));
      return;
    }
    if (this.attachFailed) return;
    if (!this.remoteClosed) this.notifyClose({ graceful: false, code, signal });
  }
  handleStdout(chunk) {
    if (this.attachFailed) return;
    if (!this.framed) {
      this.lineBuffer = this.lineBuffer.length > 0 ? Buffer.concat([this.lineBuffer, chunk]) : Buffer.from(chunk);
      const newline = this.lineBuffer.indexOf(10);
      if (newline < 0) return;
      const line = this.lineBuffer.subarray(0, newline).toString("utf8").trim();
      const rest = this.lineBuffer.subarray(newline + 1);
      this.lineBuffer = Buffer.alloc(0);
      if (!line) return;
      this.handleHelloLine(line);
      if (this.framed && rest.length > 0) this.handleFramedChunk(rest);
      return;
    }
    this.handleFramedChunk(chunk);
  }
  handleHelloLine(line) {
    let message;
    try {
      const parsed = JSON.parse(line);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("expected an object");
      message = parsed;
    } catch {
      this.failAttach(new Error("hc connect returned an invalid hello response"));
      return;
    }
    if (message.error !== void 0) {
      this.failAttach(new Error(`hc connect hello failed: ${describeRpcError(message.error)}`));
      return;
    }
    const result = message.result && typeof message.result === "object" ? message.result : null;
    if (!result || result.framed !== true) {
      this.failAttach(new Error("hc connect did not confirm framed mode"));
      return;
    }
    this.framed = true;
    this.clearAttachTimer();
    this.armAttachTimer(this.requestTimeoutMs, "hc terminal.attach timed out");
    const request = this.attachRequest;
    if (!request) {
      this.failAttach(new Error("hc connect attach request missing"));
      return;
    }
    const attachMessage = {
      jsonrpc: "2.0",
      id: 2,
      method: "terminal.attach",
      params: {
        terminal: request.terminal,
        cols: request.cols,
        rows: request.rows,
        history: request.history,
        observe: request.observe === true,
        resize_notifications: request.resizeNotifications !== false
      }
    };
    if (!this.writeFrame(0, HC_FRAME_DATA, Buffer.from(JSON.stringify(attachMessage)))) {
      this.failAttach(new Error("hc connect stdin closed before attach"));
    }
  }
  handleFramedChunk(chunk) {
    for (const frame of this.decoder.push(chunk)) this.handleFrame(frame);
  }
  handleFrame(frame) {
    if (frame.channel === 0 && frame.kind === HC_FRAME_DATA) {
      this.handleChannelZero(frame.payload);
      return;
    }
    if (this.attachChannel !== null && frame.channel === this.attachChannel && frame.kind === HC_FRAME_DATA) {
      if (frame.payload.length > 0) {
        this.writeFrame(this.attachChannel, HC_FRAME_CREDIT, encodeCreditPayload(frame.payload.length));
      }
      this.queueEvent("data", frame.payload);
      return;
    }
    if (this.attachChannel !== null && frame.channel === this.attachChannel && frame.kind === HC_FRAME_RESIZE) {
      const size = decodeResizePayload(frame.payload);
      if (size) this.queueEvent("resize", size);
      return;
    }
    if (this.attachChannel !== null && frame.channel === this.attachChannel && frame.kind === HC_FRAME_CLOSE) {
      this.remoteClosed = true;
      this.notifyClose({ graceful: true, code: 0, signal: null });
    }
  }
  handleChannelZero(payload) {
    this.channelZeroText += this.channelZeroDecoder.write(payload);
    while (this.channelZeroText.length > 0) {
      const newline = this.channelZeroText.indexOf("\n");
      let candidate = null;
      if (newline >= 0) {
        candidate = this.channelZeroText.slice(0, newline);
        this.channelZeroText = this.channelZeroText.slice(newline + 1);
      } else {
        try {
          JSON.parse(this.channelZeroText);
          candidate = this.channelZeroText;
          this.channelZeroText = "";
        } catch {
          break;
        }
      }
      if (candidate !== null) {
        const trimmed = candidate.trim();
        if (trimmed) this.handleRpcMessage(trimmed);
      }
    }
  }
  handleRpcMessage(text) {
    let message;
    try {
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return;
      message = parsed;
    } catch {
      return;
    }
    if (message.id !== 2 || !this.attachPromise) return;
    if (message.error !== void 0) {
      this.failAttach(new Error(`hc terminal.attach failed: ${describeRpcError(message.error)}`));
      return;
    }
    const result = message.result && typeof message.result === "object" ? message.result : null;
    const channel = typeof result?.channel === "number" && Number.isInteger(result.channel) && result.channel >= 1 ? result.channel : null;
    if (!result || channel === null) {
      this.failAttach(new Error("hc terminal.attach returned an invalid channel"));
      return;
    }
    const terminal = result.terminal && typeof result.terminal === "object" && !Array.isArray(result.terminal) ? result.terminal : null;
    const request = this.attachRequest;
    const attached = {
      channel,
      cols: positiveDimension(terminal?.cols, request?.cols ?? 80),
      rows: positiveDimension(terminal?.rows, request?.rows ?? 24),
      resizeNotifications: result.resize_notifications === true,
      automaticInput: result.automatic_input === true,
      terminal
    };
    this.attachChannel = channel;
    this.clearAttachTimer();
    const pending = this.attachPromise;
    this.attachPromise = null;
    pending.resolve(attached);
  }
  queueEvent(type, payload) {
    this.eventQueue.push({ type, payload });
    if (this.flushScheduled) return;
    this.flushScheduled = true;
    queueMicrotask(() => {
      this.flushScheduled = false;
      const events = this.eventQueue.splice(0);
      for (const event of events) {
        if (event.type === "error") {
          const error = errorFromUnknown(event.payload);
          if (this.listenerCount("error") > 0) this.emit("error", error);
        } else {
          this.emit(event.type, event.payload);
        }
      }
    });
  }
  notifyClose(payload) {
    if (this.closeNotified) return;
    this.closeNotified = true;
    this.queueEvent("close", payload);
  }
};
var HcRpcError = class extends Error {
  code;
  kind;
  data;
  constructor(message, options = {}) {
    super(message);
    this.name = "HcRpcError";
    this.code = options.code ?? null;
    this.kind = options.kind ?? null;
    this.data = options.data ?? null;
  }
};
var HcUnsupportedError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "HcUnsupportedError";
  }
};
var HcRequestError = class extends Error {
  delivery;
  constructor(message, delivery) {
    super(message);
    this.name = "HcRequestError";
    this.delivery = delivery;
  }
};
function isRecordValue(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
function parseSubscribeSnapshot(result) {
  if (!isRecordValue(result)) throw new Error("hc events.subscribe returned an invalid result");
  const seq = typeof result.seq === "number" && Number.isFinite(result.seq) ? Math.floor(result.seq) : 0;
  const channel = typeof result.channel === "number" && Number.isInteger(result.channel) && result.channel >= 0 ? result.channel : null;
  const rawTerminals = Array.isArray(result.terminals) ? result.terminals : [];
  const terminals = rawTerminals.filter(isRecordValue).filter((entry) => typeof entry.address === "string");
  return { seq, channel, terminals };
}
function parseMissedSnapshot(params) {
  if (!isRecordValue(params)) return null;
  let rawTerminals = params.terminals;
  if (!Array.isArray(rawTerminals) && isRecordValue(params.data) && Array.isArray(params.data.terminals)) {
    rawTerminals = params.data.terminals;
  }
  if (!Array.isArray(rawTerminals)) return null;
  const seq = typeof params.seq === "number" && Number.isFinite(params.seq) ? Math.floor(params.seq) : isRecordValue(params.data) && typeof params.data.seq === "number" && Number.isFinite(params.data.seq) ? Math.floor(params.data.seq) : 0;
  return {
    seq,
    terminals: rawTerminals.filter(isRecordValue).filter((entry) => typeof entry.address === "string")
  };
}
function parseAttachBroadcast(result, request) {
  if (!isRecordValue(result)) throw new Error("hc terminal.attach returned an invalid result");
  const channel = typeof result.channel === "number" && Number.isInteger(result.channel) && result.channel >= 1 ? result.channel : null;
  if (channel === null) throw new Error("hc terminal.attach returned an invalid channel");
  const terminal = isRecordValue(result.terminal) ? result.terminal : null;
  return {
    channel,
    cols: positiveDimension(terminal?.cols, request.cols),
    rows: positiveDimension(terminal?.rows, request.rows),
    resizeNotifications: result.resize_notifications === true,
    automaticInput: result.automatic_input === true,
    terminal
  };
}
var HcClientAttachSession = class extends EventEmitter2 {
  channel;
  cols;
  rows;
  resizeNotifications;
  automaticInput;
  terminal;
  client;
  detached = false;
  remoteClosed = false;
  transportClosed = false;
  queued = [];
  flushScheduled = false;
  constructor(client, channel, result) {
    super();
    this.client = client;
    this.channel = channel;
    this.cols = result.cols;
    this.rows = result.rows;
    this.resizeNotifications = result.resizeNotifications;
    this.automaticInput = result.automaticInput;
    this.terminal = result.terminal;
  }
  sendInput(data) {
    if (this.detached || this.remoteClosed || this.transportClosed) return false;
    return this.client.writeFrame(this.channel, HC_FRAME_DATA, Buffer.isBuffer(data) ? data : Buffer.from(data));
  }
  sendResize(cols, rows) {
    if (this.detached || this.remoteClosed || this.transportClosed) return false;
    try {
      return this.client.writeFrame(this.channel, HC_FRAME_RESIZE, encodeResizePayload(cols, rows));
    } catch {
      return false;
    }
  }
  detach() {
    if (this.detached || this.remoteClosed || this.transportClosed) return false;
    this.detached = true;
    return this.client.writeFrame(this.channel, HC_FRAME_CLOSE, Buffer.alloc(0));
  }
  get isDetached() {
    return this.detached;
  }
  get isRemoteClosed() {
    return this.remoteClosed;
  }
  handleFrame(frame) {
    if (frame.kind === HC_FRAME_DATA) {
      if (frame.payload.length > 0) {
        this.client.writeFrame(this.channel, HC_FRAME_CREDIT, encodeCreditPayload(frame.payload.length));
      }
      this.queueEvent("data", frame.payload);
      return;
    }
    if (frame.kind === HC_FRAME_RESIZE) {
      const size = decodeResizePayload(frame.payload);
      if (size) this.queueEvent("resize", size);
      return;
    }
    if (frame.kind === HC_FRAME_CLOSE) {
      if (this.remoteClosed) return;
      this.remoteClosed = true;
      this.client.forgetAttachChannel(this.channel);
      this.queueEvent("close", { graceful: true, code: 0, signal: null });
    }
  }
  handleTransportClose(error) {
    if (this.transportClosed || this.remoteClosed) return;
    this.transportClosed = true;
    this.client.forgetAttachChannel(this.channel);
    if (error && this.listenerCount("error") > 0) this.queueEvent("error", error);
    this.queueEvent("close", { graceful: false, code: null, signal: null });
  }
  queueEvent(type, payload) {
    this.queued.push({ type, payload });
    if (this.flushScheduled) return;
    this.flushScheduled = true;
    queueMicrotask(() => {
      this.flushScheduled = false;
      for (const event of this.queued.splice(0)) {
        if (event.type === "error") {
          if (this.listenerCount("error") > 0) this.emit("error", errorFromUnknown(event.payload));
        } else {
          this.emit(event.type, event.payload);
        }
      }
    });
  }
};
var HcFramedClient = class extends EventEmitter2 {
  env;
  command;
  handshakeTimeoutMs;
  requestTimeoutMs;
  reconnectMinMs;
  reconnectMaxMs;
  detachWaitMs;
  killGraceMs;
  killWaitMs;
  state = "idle";
  stopped = false;
  everSubscribed = false;
  childProc = null;
  decoder = createHcFrameDecoder();
  lineBuffer = Buffer.alloc(0);
  stderrTail = "";
  framed = false;
  channelZeroText = "";
  channelZeroDecoder = new StringDecoder("utf8");
  eventText = "";
  eventDecoder = new StringDecoder("utf8");
  eventsChannel = null;
  lastSeq = 0;
  nextId = 1;
  helloId = 0;
  helloReject = null;
  helloResolve = null;
  handshakeTimer = null;
  pending = /* @__PURE__ */ new Map();
  abandonedAttachIds = /* @__PURE__ */ new Set();
  orphanedChannels = /* @__PURE__ */ new Set();
  attachSessions = /* @__PURE__ */ new Map();
  connectWaiters = /* @__PURE__ */ new Set();
  reconnectTimer = null;
  reconnectAttempts = 0;
  reconnectPromise = null;
  closePromise = null;
  stdoutListener = null;
  stderrListener = null;
  constructor(options = {}) {
    super();
    this.env = options.env ?? process.env;
    this.command = options.command?.trim() || "hc";
    this.handshakeTimeoutMs = Math.max(50, Math.floor(options.handshakeTimeoutMs ?? 4e3));
    this.requestTimeoutMs = Math.max(50, Math.floor(options.requestTimeoutMs ?? 5e3));
    this.reconnectMinMs = Math.max(20, Math.floor(options.reconnectMinMs ?? 250));
    this.reconnectMaxMs = Math.max(this.reconnectMinMs, Math.floor(options.reconnectMaxMs ?? 5e3));
    this.detachWaitMs = Math.max(0, Math.floor(options.detachWaitMs ?? 250));
    this.killGraceMs = Math.max(0, Math.floor(options.killGraceMs ?? 500));
    this.killWaitMs = Math.max(0, Math.floor(options.killWaitMs ?? 500));
  }
  get child() {
    return this.childProc;
  }
  isSubscribed() {
    return this.state === "subscribed";
  }
  isConnecting() {
    return this.state === "connecting" || this.state === "reconnecting";
  }
  currentState() {
    return this.state;
  }
  async start(subscribeParams = {}) {
    if (this.state === "subscribed") throw new Error("HcFramedClient is already subscribed");
    this.stopped = false;
    this.state = "connecting";
    try {
      return await this.openConnection(subscribeParams);
    } catch (error) {
      this.stopped = true;
      this.state = "closed";
      this.failConnectWaiters(errorFromUnknown(error));
      await this.terminateCurrentChild({ detachWaitMs: 0 });
      throw error;
    }
  }
  async subscribeEvents(params = {}) {
    const result = await this.requestInternal("events.subscribe", params, {
      timeoutMs: this.requestTimeoutMs,
      allowBeforeSubscribe: true,
      onResult: (raw) => {
        const parsed2 = parseSubscribeSnapshot(raw);
        this.eventsChannel = parsed2.channel;
        this.lastSeq = parsed2.seq;
        this.eventText = "";
        this.eventDecoder = new StringDecoder("utf8");
        this.state = "subscribed";
        this.everSubscribed = true;
        this.reconnectAttempts = 0;
        this.emit("snapshot", { seq: parsed2.seq, terminals: parsed2.terminals });
        this.resolveConnectWaiters();
      }
    });
    if (this.stopped || this.state === "closed") {
      throw new Error("hc connect closed before subscribe completed");
    }
    const parsed = parseSubscribeSnapshot(result);
    return { seq: parsed.seq, terminals: parsed.terminals };
  }
  async openConnection(subscribeParams) {
    this.framed = false;
    this.lineBuffer = Buffer.alloc(0);
    this.channelZeroText = "";
    this.channelZeroDecoder = new StringDecoder("utf8");
    this.eventText = "";
    this.eventDecoder = new StringDecoder("utf8");
    this.eventsChannel = null;
    this.decoder = createHcFrameDecoder();
    this.stderrTail = "";
    let child;
    try {
      child = spawn2(this.command, ["connect"], { env: this.env, stdio: ["pipe", "pipe", "pipe"] });
    } catch (error) {
      throw errorFromUnknown(error);
    }
    this.childProc = child;
    child.stdin?.on("error", () => {
    });
    this.stdoutListener = (chunk) => this.handleStdout(chunk);
    child.stdout?.on("data", this.stdoutListener);
    this.stderrListener = (chunk) => {
      this.stderrTail = `${this.stderrTail}${chunk.toString("utf8")}`.slice(-512);
    };
    child.stderr?.on("data", this.stderrListener);
    child.on("error", this.boundChildError);
    child.on("exit", this.boundChildExit);
    await new Promise((resolveHello, rejectHello) => {
      this.helloReject = rejectHello;
      this.helloResolve = resolveHello;
      this.armHandshakeTimer(this.handshakeTimeoutMs, `hc connect handshake timed out`);
      this.helloId = this.nextId++;
      const hello = { jsonrpc: "2.0", id: this.helloId, method: "hello", params: { generation: 1, framed: true } };
      if (!this.writeRaw(`${JSON.stringify(hello)}
`)) {
        this.failHello(new Error("hc connect stdin is unavailable"));
      }
    });
    return await this.subscribeEvents(subscribeParams);
  }
  request(method, params = {}, options = {}) {
    if (!this.isSubscribed()) {
      return Promise.reject(new HcRequestError(`hc connect is not subscribed for ${method}`, "unsent"));
    }
    return this.requestInternal(method, params, options);
  }
  requestInternal(method, params, options = {}) {
    if (this.stopped || this.state === "closed" || this.state === "idle" || this.state === "reconnecting") {
      return Promise.reject(new HcRequestError(`hc connect is not connected for ${method}`, "unsent"));
    }
    if (!options.allowBeforeSubscribe && !this.isSubscribed()) {
      return Promise.reject(new HcRequestError(`hc connect is not subscribed for ${method}`, "unsent"));
    }
    const id = this.nextId++;
    const timeoutMs = Math.max(10, Math.floor(options.timeoutMs ?? this.requestTimeoutMs));
    return new Promise((resolve15, reject) => {
      let settled = false;
      let written = false;
      const cleanupSignal = () => {
        if (options.signal) options.signal.removeEventListener("abort", onAbort);
      };
      const finish = (error, result) => {
        if (settled) return;
        settled = true;
        const entry2 = this.pending.get(id);
        if (entry2) {
          clearTimeout(entry2.timer);
          this.pending.delete(id);
          entry2.cleanup?.();
          if (error && written && entry2.method === "terminal.attach") {
            this.abandonedAttachIds.add(id);
          }
        }
        cleanupSignal();
        if (error) reject(error);
        else resolve15(result);
      };
      const onAbort = () => finish(new HcRequestError(`hc ${method} aborted`, "unknown"));
      const timer = setTimeout(() => {
        finish(new HcRequestError(`hc ${method} timed out`, "unknown"));
      }, timeoutMs);
      timer.unref?.();
      const entry = {
        method,
        resolve: (result) => finish(null, result),
        reject: (error) => finish(error),
        timer,
        onResult: options.onResult
      };
      if (options.signal) {
        if (options.signal.aborted) {
          clearTimeout(timer);
          finish(new HcRequestError(`hc ${method} aborted`, "unknown"));
          return;
        }
        options.signal.addEventListener("abort", onAbort, { once: true });
        entry.cleanup = cleanupSignal;
      }
      this.pending.set(id, entry);
      const message = { jsonrpc: "2.0", id, method, params };
      if (!this.writeFrame(0, HC_FRAME_DATA, Buffer.from(`${JSON.stringify(message)}
`))) {
        finish(new HcRequestError(`hc connect stdin closed before ${method}`, "unsent"));
        return;
      }
      written = true;
    });
  }
  attach(request, options = {}) {
    if (this.stopped || this.state === "closed" || this.state === "idle") {
      return Promise.reject(new Error("HcFramedClient is closed"));
    }
    return new Promise((resolveAttach, rejectAttach) => {
      const startRequest = () => {
        let session = null;
        this.requestInternal("terminal.attach", {
          terminal: request.terminal,
          cols: request.cols,
          rows: request.rows,
          history: request.history,
          observe: request.observe === true,
          resize_notifications: request.resizeNotifications !== false
        }, {
          timeoutMs: options.timeoutMs ?? this.requestTimeoutMs,
          signal: options.signal,
          onResult: (raw) => {
            const parsed = parseAttachBroadcast(raw, request);
            const created = new HcClientAttachSession(this, parsed.channel, parsed);
            session = created;
            this.attachSessions.set(parsed.channel, created);
            resolveAttach(created);
          }
        }).then(() => {
          if (session) resolveAttach(session);
          else rejectAttach(new Error("hc terminal.attach returned an invalid result"));
        }, (error) => {
          if (session) this.forgetAttachChannel(session.channel);
          rejectAttach(errorFromUnknown(error));
        });
      };
      if (!this.isSubscribed()) {
        this.waitForSubscribed(options.signal, options.timeoutMs ?? this.handshakeTimeoutMs + this.requestTimeoutMs).then(() => {
          if (!this.isSubscribed()) rejectAttach(new Error("HcFramedClient is not subscribed"));
          else startRequest();
        }, rejectAttach);
      } else {
        startRequest();
      }
    });
  }
  waitForSubscribed(signal, timeoutMs = this.handshakeTimeoutMs + this.requestTimeoutMs) {
    if (this.state === "subscribed") return Promise.resolve();
    if (this.stopped || this.state === "closed") return Promise.reject(new Error("HcFramedClient is closed"));
    return new Promise((resolve15, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        settle(new Error("hc connect subscribe timed out"));
      }, Math.max(50, Math.floor(timeoutMs)));
      timer.unref?.();
      const onAbort = () => settle(new Error("hc connect attach aborted"));
      const waiter = {
        resolve: () => settle(null),
        reject: (error) => settle(error)
      };
      const settle = (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
        this.connectWaiters.delete(waiter);
        if (error) reject(error);
        else resolve15();
      };
      if (signal) {
        if (signal.aborted) {
          settle(new Error("hc connect attach aborted"));
          return;
        }
        signal.addEventListener("abort", onAbort, { once: true });
      }
      this.connectWaiters.add(waiter);
    });
  }
  async abortInitialConnect() {
    if (this.state !== "connecting" || this.everSubscribed) return;
    this.stopped = true;
    const error = new Error("hc connect initial connection cancelled");
    this.failHello(error);
    this.failPending(error);
    this.failConnectWaiters(error);
    await this.terminateCurrentChild({ detachWaitMs: 0, killGraceMs: Math.min(this.killGraceMs, 250), killWaitMs: Math.min(this.killWaitMs, 300) });
    this.clearReconnectTimer();
    this.state = "closed";
  }
  async close() {
    if (this.closePromise) return this.closePromise;
    this.closePromise = this.closeInternal();
    return this.closePromise;
  }
  async closeInternal() {
    this.stopped = true;
    this.clearReconnectTimer();
    this.abandonedAttachIds.clear();
    this.orphanedChannels.clear();
    this.failHello(new Error("hc connect closed"));
    const closedError = new Error("hc connect closed");
    this.failPending(closedError);
    this.failConnectWaiters(closedError);
    const proc = this.childProc;
    let anyDetached = false;
    for (const session of [...this.attachSessions.values()]) {
      if (session.isRemoteClosed) continue;
      if (session.isDetached) {
        anyDetached = true;
        continue;
      }
      try {
        if (session.detach()) anyDetached = true;
      } catch {
      }
    }
    if (proc && proc.pid !== void 0 && proc.exitCode === null && proc.signalCode === null) {
      let exited = false;
      const exitPromise = new Promise((resolveExit) => {
        const done = () => {
          exited = true;
          proc.removeListener("exit", done);
          proc.removeListener("error", done);
          resolveExit();
        };
        proc.once("exit", done);
        proc.once("error", done);
      });
      const wait = (ms) => new Promise((resolveWait) => {
        const timer = setTimeout(resolveWait, ms);
        timer.unref?.();
      });
      const hasExited = () => exited || proc.exitCode !== null || proc.signalCode !== null;
      if (anyDetached && this.detachWaitMs > 0 && !hasExited()) {
        await Promise.race([exitPromise, wait(this.detachWaitMs)]);
      }
      if (!hasExited()) {
        try {
          proc.kill("SIGTERM");
        } catch {
        }
        if (this.killGraceMs > 0 && !hasExited()) await Promise.race([exitPromise, wait(this.killGraceMs)]);
      }
      if (!hasExited()) {
        try {
          proc.kill("SIGKILL");
        } catch {
        }
        if (this.killWaitMs > 0 && !hasExited()) await Promise.race([exitPromise, wait(this.killWaitMs)]);
      }
    }
    for (const session of [...this.attachSessions.values()]) {
      session.handleTransportClose();
    }
    this.attachSessions.clear();
    await this.terminateCurrentChild({ detachWaitMs: 0 });
    this.state = "closed";
  }
  async terminateCurrentChild(options = {}) {
    const proc = this.childProc;
    if (!proc) {
      this.disposeCurrentChild();
      return;
    }
    const detachWaitMs = Math.max(0, Math.floor(options.detachWaitMs ?? this.detachWaitMs));
    const killGraceMs = Math.max(0, Math.floor(options.killGraceMs ?? this.killGraceMs));
    const killWaitMs = Math.max(0, Math.floor(options.killWaitMs ?? this.killWaitMs));
    this.clearHandshakeTimer();
    if (proc.pid !== void 0 && proc.exitCode === null && proc.signalCode === null) {
      let exited = false;
      const exitPromise = new Promise((resolveExit) => {
        const done = () => {
          exited = true;
          proc.removeListener("exit", done);
          proc.removeListener("error", done);
          resolveExit();
        };
        proc.once("exit", done);
        proc.once("error", done);
      });
      const wait = (ms) => new Promise((resolveWait) => {
        const timer = setTimeout(resolveWait, ms);
        timer.unref?.();
      });
      const hasExited = () => exited || proc.exitCode !== null || proc.signalCode !== null;
      if (detachWaitMs > 0 && !hasExited()) await Promise.race([exitPromise, wait(detachWaitMs)]);
      if (!hasExited()) {
        try {
          proc.kill("SIGTERM");
        } catch {
        }
        if (killGraceMs > 0 && !hasExited()) await Promise.race([exitPromise, wait(killGraceMs)]);
      }
      if (!hasExited()) {
        try {
          proc.kill("SIGKILL");
        } catch {
        }
        if (killWaitMs > 0 && !hasExited()) await Promise.race([exitPromise, wait(killWaitMs)]);
      }
    }
    this.disposeCurrentChild();
  }
  disposeCurrentChild() {
    this.clearHandshakeTimer();
    const child = this.childProc;
    this.childProc = null;
    if (!child) return;
    if (this.stdoutListener) child.stdout?.removeListener("data", this.stdoutListener);
    if (this.stderrListener) child.stderr?.removeListener("data", this.stderrListener);
    child.removeListener("error", this.boundChildError);
    child.removeListener("exit", this.boundChildExit);
    this.stdoutListener = null;
    this.stderrListener = null;
    try {
      child.stdin?.destroy();
    } catch {
    }
    try {
      child.stdout?.destroy();
    } catch {
    }
    try {
      child.stderr?.destroy();
    } catch {
    }
  }
  boundChildError = (error) => this.handleChildError(error);
  boundChildExit = (code, signal) => this.handleChildExit(code, signal);
  writeRaw(line) {
    const stdin = this.childProc?.stdin;
    if (!stdin || stdin.destroyed || stdin.writableEnded || !stdin.writable) return false;
    try {
      stdin.write(line);
      return true;
    } catch {
      return false;
    }
  }
  writeFrame(channel, kind, payload) {
    const stdin = this.childProc?.stdin;
    if (!stdin || stdin.destroyed || stdin.writableEnded || !stdin.writable) return false;
    try {
      stdin.write(encodeHcFrame(channel, kind, payload));
      return true;
    } catch {
      return false;
    }
  }
  forgetAttachChannel(channel) {
    this.attachSessions.delete(channel);
  }
  armHandshakeTimer(timeoutMs, message) {
    this.clearHandshakeTimer();
    this.handshakeTimer = setTimeout(() => {
      this.handshakeTimer = null;
      this.failHello(new Error(message));
    }, timeoutMs);
    this.handshakeTimer.unref?.();
  }
  clearHandshakeTimer() {
    if (!this.handshakeTimer) return;
    clearTimeout(this.handshakeTimer);
    this.handshakeTimer = null;
  }
  clearReconnectTimer() {
    if (!this.reconnectTimer) return;
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
  }
  failHello(error) {
    const reject = this.helloReject;
    this.helloReject = null;
    this.helloResolve = null;
    this.clearHandshakeTimer();
    if (!reject) return;
    reject(error);
  }
  resolveHello() {
    const resolve15 = this.helloResolve;
    this.helloReject = null;
    this.helloResolve = null;
    this.clearHandshakeTimer();
    resolve15?.();
  }
  failPending(error) {
    const rejected = error instanceof HcRequestError ? error : new HcRequestError(error.message, "unknown");
    for (const [id, entry] of [...this.pending]) {
      this.pending.delete(id);
      clearTimeout(entry.timer);
      entry.cleanup?.();
      entry.reject(rejected);
    }
  }
  failConnectWaiters(error) {
    for (const waiter of [...this.connectWaiters]) waiter.reject(error);
    this.connectWaiters.clear();
  }
  resolveConnectWaiters() {
    for (const waiter of [...this.connectWaiters]) waiter.resolve();
    this.connectWaiters.clear();
  }
  failInitialSubscribe(error) {
    this.failPending(error);
    this.failConnectWaiters(error);
    this.disposeCurrentChild();
  }
  handleChildError(error) {
    if (this.helloReject) {
      this.failHello(error);
      return;
    }
    if (this.stopped) return;
    if (!this.everSubscribed) {
      this.failInitialSubscribe(error);
      return;
    }
    this.handleDisconnect(error);
  }
  handleChildExit(code, signal) {
    if (this.helloReject) {
      const suffix = this.stderrTail.trim();
      const detail2 = code !== null ? ` (code ${code})` : signal ? ` (${signal})` : "";
      this.failHello(new Error(`hc connect exited before subscribe${detail2}${suffix ? `: ${suffix}` : ""}`));
      return;
    }
    if (this.stopped) return;
    if (!this.everSubscribed) {
      const suffix = this.stderrTail.trim();
      const detail2 = code !== null ? ` (code ${code})` : signal ? ` (${signal})` : "";
      this.failInitialSubscribe(new Error(`hc connect exited before subscribe${detail2}${suffix ? `: ${suffix}` : ""}`));
      return;
    }
    const detail = code !== null ? `code ${code}` : signal ? String(signal) : "closed";
    this.handleDisconnect(new Error(`hc connect exited (${detail})`));
  }
  handleDisconnect(error) {
    if (this.state === "closed" || this.state === "reconnecting") return;
    this.framed = false;
    this.eventsChannel = null;
    this.abandonedAttachIds.clear();
    this.orphanedChannels.clear();
    this.state = "reconnecting";
    this.failPending(error);
    for (const session of [...this.attachSessions.values()]) {
      session.handleTransportClose(error);
    }
    this.attachSessions.clear();
    this.emit("disconnected", error);
    if (this.stopped) return;
    const schedule = () => {
      if (this.stopped || this.state !== "reconnecting") return;
      this.scheduleReconnect();
    };
    void this.terminateCurrentChild({ detachWaitMs: 0 }).then(schedule, schedule);
  }
  scheduleReconnect() {
    if (this.stopped) return;
    this.clearReconnectTimer();
    const delay = Math.min(this.reconnectMaxMs, this.reconnectMinMs * 2 ** Math.min(this.reconnectAttempts, 10));
    this.reconnectAttempts += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.attemptReconnect();
    }, delay);
    this.reconnectTimer.unref?.();
  }
  async attemptReconnect() {
    if (this.stopped || this.state !== "reconnecting") return;
    if (this.reconnectPromise) return this.reconnectPromise;
    this.state = "connecting";
    this.reconnectPromise = (async () => {
      try {
        await this.openConnection({});
        this.resolveConnectWaiters();
      } catch {
        await this.terminateCurrentChild({ detachWaitMs: 0 });
        if (this.stopped) return;
        this.state = "reconnecting";
        this.scheduleReconnect();
      } finally {
        this.reconnectPromise = null;
      }
    })();
    return this.reconnectPromise;
  }
  handleStdout(chunk) {
    if (!this.framed) {
      this.lineBuffer = this.lineBuffer.length > 0 ? Buffer.concat([this.lineBuffer, chunk]) : Buffer.from(chunk);
      const newline = this.lineBuffer.indexOf(10);
      if (newline < 0) return;
      const line = this.lineBuffer.subarray(0, newline).toString("utf8").trim();
      const rest = this.lineBuffer.subarray(newline + 1);
      this.lineBuffer = Buffer.alloc(0);
      if (!line) return;
      this.handleHelloLine(line);
      if (this.framed && rest.length > 0) this.handleFramedChunk(rest);
      return;
    }
    this.handleFramedChunk(chunk);
  }
  handleHelloLine(line) {
    let message;
    try {
      const parsed = JSON.parse(line);
      if (!isRecordValue(parsed)) throw new Error("expected an object");
      message = parsed;
    } catch {
      this.failHello(new Error("hc connect returned an invalid hello response"));
      return;
    }
    if (message.error !== void 0) {
      this.failHello(new Error(`hc connect hello failed: ${describeRpcError(message.error)}`));
      return;
    }
    const result = isRecordValue(message.result) ? message.result : null;
    if (!result || result.framed !== true) {
      this.failHello(new Error("hc connect did not confirm framed mode"));
      return;
    }
    const methods = Array.isArray(result.methods) ? result.methods.filter((entry) => typeof entry === "string") : [];
    if (!methods.includes("events.subscribe")) {
      this.failHello(new HcUnsupportedError("hc connect does not support events.subscribe"));
      return;
    }
    this.framed = true;
    this.resolveHello();
  }
  handleFramedChunk(chunk) {
    for (const frame of this.decoder.push(chunk)) this.handleFrame(frame);
  }
  handleFrame(frame) {
    if (this.stopped || this.state === "reconnecting" || this.state === "closed") return;
    if (frame.channel >= 1 && this.orphanedChannels.has(frame.channel)) {
      if (frame.kind === HC_FRAME_DATA) {
        if (frame.payload.length > 0) {
          this.writeFrame(frame.channel, HC_FRAME_CREDIT, encodeCreditPayload(frame.payload.length));
        }
      } else if (frame.kind === HC_FRAME_CLOSE) {
        this.orphanedChannels.delete(frame.channel);
      }
      return;
    }
    if (frame.channel === 0 && frame.kind === HC_FRAME_DATA) {
      if (this.eventsChannel === 0 && frame.payload.length > 0) {
        this.writeFrame(0, HC_FRAME_CREDIT, encodeCreditPayload(frame.payload.length));
      }
      this.consumeJsonLines(frame.payload, "channelZeroText");
      return;
    }
    if (this.eventsChannel !== null && frame.channel === this.eventsChannel && frame.kind === HC_FRAME_DATA) {
      if (frame.payload.length > 0) {
        this.writeFrame(this.eventsChannel, HC_FRAME_CREDIT, encodeCreditPayload(frame.payload.length));
      }
      this.consumeJsonLines(frame.payload, "eventText");
      return;
    }
    const session = this.attachSessions.get(frame.channel);
    if (session) session.handleFrame(frame);
  }
  consumeJsonLines(payload, field) {
    if (field === "eventText") {
      this.eventText += this.eventDecoder.write(payload);
    } else {
      this.channelZeroText += this.channelZeroDecoder.write(payload);
    }
    this.drainJsonLines(field);
  }
  drainJsonLines(field) {
    while (this[field].length > 0) {
      const newline = this[field].indexOf("\n");
      let candidate = null;
      if (newline >= 0) {
        candidate = this[field].slice(0, newline);
        this[field] = this[field].slice(newline + 1);
      } else {
        try {
          JSON.parse(this[field]);
          candidate = this[field];
          this[field] = "";
        } catch {
          break;
        }
      }
      if (candidate === null) continue;
      const trimmed = candidate.trim();
      if (!trimmed) continue;
      this.handleJsonMessage(trimmed);
    }
  }
  handleJsonMessage(text) {
    let message;
    try {
      const parsed = JSON.parse(text);
      if (!isRecordValue(parsed)) return;
      message = parsed;
    } catch {
      return;
    }
    if (typeof message.id === "number") {
      this.handleRpcResponse(message);
      return;
    }
    if (typeof message.method === "string") {
      this.handleNotification(message.method, message.params);
    }
  }
  handleRpcResponse(message) {
    const id = message.id;
    const entry = this.pending.get(id);
    if (!entry) {
      if (this.abandonedAttachIds.delete(id) && message.error === void 0 && isRecordValue(message.result)) {
        const channel = message.result.channel;
        if (typeof channel === "number" && Number.isInteger(channel) && channel >= 1) {
          this.orphanedChannels.add(channel);
          this.writeFrame(channel, HC_FRAME_CLOSE, Buffer.alloc(0));
        }
      }
      return;
    }
    if (message.error !== void 0) {
      const error = message.error;
      const record = isRecordValue(error) ? error : {};
      const data = isRecordValue(record.data) ? record.data : null;
      const kind = data && typeof data.kind === "string" ? data.kind : null;
      const code = typeof record.code === "number" ? record.code : null;
      const messageText = typeof record.message === "string" ? record.message : describeRpcError(error);
      entry.reject(new HcRpcError(messageText, { code, kind, data }));
      return;
    }
    if (entry.onResult) {
      try {
        entry.onResult(message.result ?? null);
      } catch (error) {
        entry.reject(errorFromUnknown(error));
        return;
      }
    }
    entry.resolve(message.result ?? null);
  }
  handleNotification(method, rawParams) {
    const params = isRecordValue(rawParams) ? rawParams : {};
    if (method === "heartbeat") {
      this.emit("heartbeat", params);
      return;
    }
    if (method === "missed") {
      const snapshot = parseMissedSnapshot(params);
      if (snapshot) {
        this.lastSeq = snapshot.seq;
        this.emit("missed", snapshot);
      }
      return;
    }
    if (method === "event") {
      const type = typeof params.type === "string" ? params.type : "unknown";
      if (type === "missed") {
        const snapshot = parseMissedSnapshot(params.data ?? params);
        if (snapshot) {
          this.lastSeq = snapshot.seq;
          this.emit("missed", snapshot);
          return;
        }
      }
      const data = isRecordValue(params.data) ? params.data : {};
      const seq = typeof params.seq === "number" && Number.isFinite(params.seq) ? Math.floor(params.seq) : null;
      if (seq !== null && seq <= this.lastSeq) return;
      const terminal = typeof params.terminal === "string" ? params.terminal : typeof data.address === "string" ? data.address : null;
      if (seq !== null) this.lastSeq = seq;
      this.emit("event", { type, terminal, data, seq });
      return;
    }
    this.emit("notification", { method, params });
  }
};

// src/core/board-server.ts
var MAX_TERMINAL_INPUT_BYTES = 64 * 1024;
var MAX_TERMINAL_INPUT_BASE64 = Math.ceil(MAX_TERMINAL_INPUT_BYTES / 3) * 4;
var SSE_HEADERS = {
  "Content-Type": "text/event-stream; charset=utf-8",
  "Cache-Control": "no-cache, no-transform",
  Connection: "keep-alive",
  "X-Accel-Buffering": "no"
};
function nowIso() {
  return (/* @__PURE__ */ new Date()).toISOString();
}
function parseCookies(header) {
  const cookies = /* @__PURE__ */ new Map();
  for (const part of (header ?? "").split(";")) {
    const index = part.indexOf("=");
    if (index <= 0) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    try {
      cookies.set(key, decodeURIComponent(value));
    } catch {
      cookies.set(key, value);
    }
  }
  return cookies;
}
function tokenEquals(candidate, expected) {
  const a = Buffer.from(candidate);
  const b3 = Buffer.from(expected);
  return a.length === b3.length && timingSafeEqual(a, b3);
}
function parseDimension(value) {
  const numeric = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
  return Number.isFinite(numeric) && numeric > 0 ? Math.floor(numeric) : null;
}
function parseBoundedQueryInt(raw, min, max, name) {
  if (raw === null || raw.trim() === "") return null;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    throw Object.assign(new Error(`Invalid ${name}`), { statusCode: 400 });
  }
  const value = Number(trimmed);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw Object.assign(new Error(`Invalid ${name}`), { statusCode: 400 });
  }
  return value;
}
function terminalDimensions(raw, detail) {
  return {
    cols: parseDimension(detail?.cols) ?? parseDimension(raw.cols),
    rows: parseDimension(detail?.rows) ?? parseDimension(raw.rows)
  };
}
function normalizedStatus(raw, detail) {
  if (typeof raw.status === "string") return raw.status;
  if (isRecord(raw.status) && typeof raw.status.state === "string") return raw.status.state;
  if (detail && isRecord(detail.status) && typeof detail.status.state === "string") return detail.status.state;
  if (detail && typeof detail.status === "string") return detail.status;
  return null;
}
function classifyTerminal(terminal, openTargets) {
  const status = terminal.status?.toLowerCase() ?? "";
  const blocked = status === "blocked" || status === "error";
  const deliveryBlocked = terminal.labels.delivery === "blocked";
  const linked = openTargets.has(terminal.address) || terminal.name !== null && openTargets.has(terminal.name);
  if (linked || blocked || deliveryBlocked) return "needs_attention";
  if (terminal.state !== "live" || terminal.exitCode !== null) return "finished";
  if (status === "working") return "working";
  return "idle";
}
function buildTerminalView(raw, detail, openTargets, hostHome, workspaceRoots = [hostHome]) {
  const rawLabels = isRecord(raw.labels) ? raw.labels : {};
  const detailLabels = detail && isRecord(detail.labels) ? detail.labels : {};
  const labels = {};
  for (const [key, value] of [...Object.entries(rawLabels), ...Object.entries(detailLabels)]) {
    labels[key] = String(value);
  }
  const address = String(raw.address ?? "");
  const cwd = typeof raw.cwd === "string" ? raw.cwd : null;
  const foregroundName = isRecord(raw.foreground) && typeof raw.foreground.name === "string" ? raw.foreground.name : null;
  let workspace = null;
  if (cwd) {
    for (const root2 of workspaceRoots) {
      if (!root2 || !isInsideDir2(cwd, root2)) continue;
      if (!workspace || root2.length > workspace.length) workspace = root2;
    }
  }
  const dimensions = terminalDimensions(raw, detail);
  const base = {
    address,
    name: typeof raw.name === "string" && raw.name ? raw.name : null,
    agent: typeof raw.agent === "string" ? raw.agent : foregroundName,
    cwd,
    state: String(raw.state ?? "unknown"),
    status: normalizedStatus(raw, detail),
    turn: typeof raw.turn === "number" ? raw.turn : null,
    where: typeof raw.where === "string" ? raw.where : typeof labels.where === "string" ? labels.where : null,
    parent: typeof raw.parent === "string" ? raw.parent : null,
    exitCode: typeof raw.exit_code === "number" ? raw.exit_code : typeof raw.exitCode === "number" ? raw.exitCode : null,
    cols: dimensions.cols,
    rows: dimensions.rows,
    labels,
    workspaceMatch: workspace !== null,
    workspace,
    kind: labels.kind ?? null,
    group: "idle"
  };
  base.group = classifyTerminal(base, openTargets);
  return base;
}
function readBody(req, limit = 1e6) {
  return new Promise((resolvePromise, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error("Request body too large"), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolvePromise(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}
async function readJsonBody(req) {
  const text = await readBody(req);
  if (!text.trim()) return {};
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw Object.assign(new Error("Invalid JSON body"), { statusCode: 400 });
  }
  if (!isRecord(parsed)) throw Object.assign(new Error("Expected a JSON object body"), { statusCode: 400 });
  return parsed;
}
function sendJson(res, status, payload) {
  if (res.writableEnded) return;
  const body = `${JSON.stringify(payload)}
`;
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Content-Length": Buffer.byteLength(body).toString()
  });
  res.end(body);
}
function sendText(res, status, text) {
  if (res.writableEnded) return;
  res.writeHead(status, {
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  res.end(text);
}
function serveAsset(res, name) {
  const files = {
    "index.html": "text/html; charset=utf-8",
    "app.js": "text/javascript; charset=utf-8",
    "styles.css": "text/css; charset=utf-8"
  };
  const content = readBoardAsset(name);
  if (content === null) {
    sendText(res, 404, "Board asset missing. Run npm run build.\n");
    return;
  }
  res.writeHead(200, {
    "Content-Type": files[name],
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'",
    "Content-Length": Buffer.byteLength(content).toString()
  });
  res.end(content);
}
function createBoardServer(options) {
  const home = resolve6(options.home);
  const host = options.host ?? DEFAULT_BOARD_HOST;
  const requestedPort = options.port ?? DEFAULT_BOARD_PORT;
  const publicUrl = options.publicUrl ? options.publicUrl.replace(/\/+$/, "") : null;
  const hcEnabled = options.hcEnabled !== false;
  const env = options.env ?? process.env;
  const hcOptions = { env };
  const streamHeartbeatMs = Math.max(10, Math.floor(options.terminalStreamHeartbeatMs ?? 15e3));
  const observerKillGraceMs = Math.max(10, Math.floor(options.terminalObserverKillGraceMs ?? 500));
  const interactiveDetachGraceMs = Math.max(10, Math.floor(options.interactiveDetachGraceMs ?? 250));
  const idleGraceMs = options.idleGraceMs ?? boardIdleGraceMs(env);
  if (!Number.isInteger(idleGraceMs) || idleGraceMs < 0) {
    throw new Error(`Invalid board idle grace "${String(options.idleGraceMs)}": expected a non-negative integer.`);
  }
  let autoShutdown = Boolean(options.autoShutdown);
  let everAcquired = false;
  let idleShutdownAt = null;
  let publishedLifecycleSignature = "";
  const sessions = /* @__PURE__ */ new Map();
  let idleTimer = null;
  let sessionSweep = null;
  const paths = boardPaths(home);
  const token = randomBytes2(32).toString("base64url");
  const startedAt = nowIso();
  let actualPort = requestedPort;
  let serverInfo = {
    token,
    pid: process.pid,
    host,
    port: actualPort,
    home,
    publicUrl,
    startedAt,
    url: baseUrlFor(host, actualPort, publicUrl)
  };
  const workspaces = [home];
  const stopHooks = [];
  const terminalStreams = /* @__PURE__ */ new Set();
  const interactiveStreams = /* @__PURE__ */ new Map();
  const pendingInteractiveClosures = /* @__PURE__ */ new Set();
  const activeInteractiveConnects = /* @__PURE__ */ new Set();
  let unifiedClient = null;
  let unifiedMode = false;
  let unifiedSubscribed = false;
  const liveTerminals = /* @__PURE__ */ new Map();
  let unifiedDeliveryTimer = null;
  const sseClients = /* @__PURE__ */ new Set();
  const sseTimers = /* @__PURE__ */ new Map();
  let httpServer = null;
  let scheduler = null;
  let poller = null;
  let hcEventsChild = null;
  let hcEventsAlive = false;
  let refreshTimer = null;
  let refreshPending = false;
  let deliveryRunning = false;
  let deliveryQueued = false;
  let stopped = false;
  let lastTerminalSignature = "";
  let terminalSnapshot = {
    available: false,
    terminals: [],
    hostHome: home,
    events: false,
    updatedAt: startedAt
  };
  function sameWorkspace(a, b3) {
    return sameBoardHome(a, b3);
  }
  function findRegistered(homePath) {
    return workspaces.find((workspace) => sameWorkspace(workspace, homePath)) ?? null;
  }
  function loadWorkspaces() {
    const parsed = (() => {
      try {
        return JSON.parse(readFileSync6(paths.workspacesFile, "utf8"));
      } catch {
        return null;
      }
    })();
    if (!isRecord(parsed) || !Array.isArray(parsed.workspaces)) return;
    for (const entry of parsed.workspaces) {
      if (typeof entry !== "string" || !entry.trim()) continue;
      const candidate = resolve6(entry);
      if (!existsSync6(candidate) || findRegistered(candidate)) continue;
      workspaces.push(candidate);
    }
  }
  function trackInteractiveClosure(promise) {
    pendingInteractiveClosures.add(promise);
    void promise.then(
      () => {
        pendingInteractiveClosures.delete(promise);
      },
      () => {
        pendingInteractiveClosures.delete(promise);
      }
    );
    return promise;
  }
  function persistWorkspaces() {
    atomicWriteJson(paths.workspacesFile, { workspaces }, 384);
  }
  function lifecycleSnapshot() {
    const countingDown = Boolean(autoShutdown && everAcquired && sessions.size === 0 && idleTimer && idleShutdownAt);
    return {
      activeSessions: sessions.size,
      autoShutdown,
      idleGraceMs,
      shutdownAt: countingDown ? idleShutdownAt : null
    };
  }
  function publishLifecycle() {
    const snapshot = lifecycleSnapshot();
    const signature = JSON.stringify(snapshot);
    if (signature === publishedLifecycleSignature) return;
    publishedLifecycleSignature = signature;
    broadcast("lifecycle", snapshot);
  }
  function clearIdleShutdown() {
    if (idleTimer) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
    idleShutdownAt = null;
  }
  function scheduleIdleShutdown() {
    if (stopped || !autoShutdown || !everAcquired || sessions.size > 0 || idleTimer) return;
    idleShutdownAt = new Date(Date.now() + idleGraceMs).toISOString();
    idleTimer = setTimeout(() => {
      idleTimer = null;
      idleShutdownAt = null;
      if (stopped || !autoShutdown || sessions.size > 0) return;
      void controller.stop();
    }, idleGraceMs);
    idleTimer.unref?.();
  }
  function persistInstance() {
    autoShutdown = false;
    clearIdleShutdown();
    publishLifecycle();
  }
  function validateSessionId(value) {
    if (typeof value !== "string" || !value.trim() || value.length > 256 || value.includes("\0")) {
      throw Object.assign(new Error("Expected a non-empty sessionId"), { statusCode: 400 });
    }
    return value.trim();
  }
  function reclaimSessions() {
    if (stopped || sessions.size === 0) return;
    let terminalStates = null;
    let hcListed = false;
    const removed = [];
    const pidDead = (lease) => lease.pid !== void 0 && !isPidAlive(lease.pid);
    for (const [id, lease] of [...sessions]) {
      if (lease.hcTerminal && hcEnabled) {
        if (!hcListed) {
          hcListed = true;
          const sourceTerminals = unifiedMode && unifiedSubscribed ? [...liveTerminals.values()] : hcLsLocal();
          if (sourceTerminals) {
            terminalStates = /* @__PURE__ */ new Map();
            for (const terminal of sourceTerminals) {
              const address = String(terminal.address ?? "");
              const state = String(terminal.state ?? "unknown");
              if (address) terminalStates.set(address, state);
              if (typeof terminal.name === "string" && terminal.name) terminalStates.set(terminal.name, state);
            }
          } else {
            terminalStates = null;
          }
        }
      }
      if (lease.hcTerminal && terminalStates) {
        const state = terminalStates.get(lease.hcTerminal);
        if (state !== "live") removed.push(id);
      } else if (pidDead(lease)) {
        removed.push(id);
      }
    }
    for (const id of removed) sessions.delete(id);
    if (removed.length > 0) {
      if (sessions.size === 0) scheduleIdleShutdown();
      publishLifecycle();
    }
  }
  function collectItems() {
    const result = [];
    for (const workspace of workspaces) {
      for (const item of listBoardItems(workspace)) {
        result.push({ ...item, home: workspace });
      }
    }
    return result.sort((a, b3) => b3.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b3.id));
  }
  function collectOpenTargets() {
    const targets = /* @__PURE__ */ new Set();
    for (const item of collectItems()) {
      if (item.status !== "open") continue;
      if (item.replyTo) targets.add(item.replyTo);
      if (item.delivery?.target) targets.add(item.delivery.target);
    }
    return targets;
  }
  function broadcast(event, data) {
    const frame = `event: ${event}
data: ${JSON.stringify(data)}

`;
    for (const client of [...sseClients]) {
      try {
        if (client.writableEnded) throw new Error("closed");
        client.write(frame);
      } catch {
        sseClients.delete(client);
        const timer = sseTimers.get(client);
        if (timer) clearInterval(timer);
        sseTimers.delete(client);
      }
    }
  }
  function broadcastItems() {
    broadcast("items", { hostHome: home, items: collectItems(), lifecycle: lifecycleSnapshot() });
  }
  function broadcastWorkspaces() {
    broadcast("workspaces", { hostHome: home, workspaces: [...workspaces] });
  }
  function broadcastTerminals() {
    broadcast("terminals", terminalSnapshot);
  }
  function hcLsLocal() {
    if (!hcEnabled) return null;
    const res = hcRun(["ls", "--all", "--json"], { ...hcOptions, timeout: 5e3 });
    if (res.error || res.status !== 0) return null;
    let parsed;
    try {
      parsed = JSON.parse(res.stdout);
    } catch {
      return null;
    }
    if (!isRecord(parsed) || !Array.isArray(parsed.terminals)) return null;
    return parsed.terminals.filter(isRecord).filter((terminal) => {
      const address = String(terminal.address ?? "");
      return address.length > 0 && !address.includes("/");
    });
  }
  function finalizeTerminalSnapshot(available, views, eventsFlag) {
    if (available) {
      for (const session of [...terminalStreams]) {
        const view = views.find((entry) => entry.address === session.terminalId || entry.name === session.terminalId);
        if (view && view.cols !== null && view.rows !== null) session.notifySize(view.cols, view.rows);
      }
    }
    const next = {
      available,
      terminals: views,
      hostHome: home,
      events: eventsFlag,
      updatedAt: nowIso()
    };
    const signature = JSON.stringify({
      available: next.available,
      events: next.events,
      terminals: next.terminals
    });
    terminalSnapshot = next;
    if (signature !== lastTerminalSignature) {
      lastTerminalSignature = signature;
      broadcastTerminals();
    }
    return terminalSnapshot;
  }
  function rebuildUnifiedSnapshot(_reason) {
    if (stopped) return terminalSnapshot;
    const openTargets = collectOpenTargets();
    const views = [];
    for (const raw of liveTerminals.values()) {
      const address = String(raw.address ?? "");
      if (!address || address.includes("/")) continue;
      const view = buildTerminalView(raw, null, openTargets, home, workspaces);
      if (view.labels.kind === "board" || view.labels.kind === "board-link") continue;
      views.push(view);
    }
    return finalizeTerminalSnapshot(true, views, unifiedSubscribed);
  }
  function refreshTerminals(_reason) {
    if (stopped) return terminalSnapshot;
    if (unifiedMode) return rebuildUnifiedSnapshot(_reason);
    const rawTerminals = hcLsLocal();
    if (!rawTerminals) {
      return finalizeTerminalSnapshot(false, [], hcEventsAlive);
    }
    const openTargets = collectOpenTargets();
    const views = [];
    for (const raw of rawTerminals) {
      const address = String(raw.address ?? "");
      const detail = hcGetTerminal(address, { ...hcOptions, timeout: 2e3 });
      const view = buildTerminalView(raw, detail, openTargets, home, workspaces);
      if (view.labels.kind === "board" || view.labels.kind === "board-link") continue;
      views.push(view);
    }
    return finalizeTerminalSnapshot(true, views, hcEventsAlive);
  }
  function activateUnifiedMode() {
    unifiedMode = true;
    unifiedSubscribed = true;
    if (poller) {
      clearInterval(poller);
      poller = null;
    }
    if (refreshTimer) {
      clearTimeout(refreshTimer);
      refreshTimer = null;
      refreshPending = false;
    }
    if (hcEventsChild) {
      try {
        hcEventsChild.kill("SIGTERM");
      } catch {
      }
      hcEventsChild = null;
    }
    hcEventsAlive = false;
  }
  function scheduleDeliveryFromUnified() {
    if (stopped || unifiedDeliveryTimer) return;
    unifiedDeliveryTimer = setTimeout(() => {
      unifiedDeliveryTimer = null;
      if (!stopped) processDeliveries();
    }, 0);
    unifiedDeliveryTimer.unref?.();
  }
  function applyUnifiedSnapshot(snapshot) {
    liveTerminals.clear();
    for (const terminal of snapshot.terminals) {
      const address = typeof terminal.address === "string" ? terminal.address : "";
      if (!address) continue;
      liveTerminals.set(address, {
        ...terminal,
        labels: isRecord(terminal.labels) ? { ...terminal.labels } : {}
      });
    }
    activateUnifiedMode();
    rebuildUnifiedSnapshot("unified-snapshot");
    reclaimSessions();
    scheduleDeliveryFromUnified();
  }
  function applyUnifiedEvent(notification) {
    const type = notification.type;
    const data = isRecord(notification.data) ? notification.data : {};
    const address = notification.terminal ?? (typeof data.address === "string" ? data.address : null);
    if (!address) return;
    if (type === "removed") {
      liveTerminals.delete(address);
      rebuildUnifiedSnapshot("unified-removed");
      reclaimSessions();
      scheduleDeliveryFromUnified();
      return;
    }
    const existing = liveTerminals.get(address);
    let next;
    if (type === "created") {
      const base = typeof data.address === "string" ? { ...data } : { ...existing ?? { address }, ...data, address };
      next = { ...base, address, labels: isRecord(base.labels) ? { ...base.labels } : {} };
    } else if (type === "restarted") {
      const base = typeof data.address === "string" ? { ...existing, ...data } : { ...existing ?? { address }, ...data };
      next = { ...base, address, state: "live", exit_code: null, finished_ms: null, reason: null };
    } else if (type === "finished") {
      const base = existing ? { ...existing } : { address };
      next = { ...base, ...data, address, state: "finished", status: data.status !== void 0 ? data.status : null };
    } else if (type === "labels") {
      next = { ...existing ?? { address }, address, labels: isRecord(data.labels) ? { ...data.labels } : {} };
    } else if (type === "foreground") {
      next = { ...existing ?? { address }, address, foreground: { ...data } };
    } else if (type === "status") {
      const base = existing ? { ...existing } : { address, state: "live" };
      const statusPayload = data.status !== void 0 ? data.status : typeof data.state === "string" || typeof data.app === "string" ? { ...data } : null;
      next = {
        ...base,
        address,
        state: typeof base.state === "string" && base.state ? base.state : "live",
        status: statusPayload,
        ...typeof data.status_ms === "number" ? { status_ms: data.status_ms } : {}
      };
    } else if (type === "size") {
      next = {
        ...existing ?? { address, state: "live" },
        address,
        ...typeof data.cols === "number" ? { cols: data.cols } : {},
        ...typeof data.rows === "number" ? { rows: data.rows } : {}
      };
    } else if (type === "turn") {
      next = {
        ...existing ?? { address, state: "live" },
        address,
        ...typeof data.turn === "number" ? { turn: data.turn } : {}
      };
    } else if (type === "title") {
      next = {
        ...existing ?? { address, state: "live" },
        address,
        ...typeof data.title === "string" ? { title: data.title } : {}
      };
    } else if (type === "keep") {
      next = {
        ...existing ?? { address, state: "live" },
        address,
        ...typeof data.keep === "boolean" ? { keep: data.keep } : {}
      };
    } else if (type === "doc") {
      return;
    } else {
      const { state: _ignoredState, ...safeData } = data;
      next = { ...existing ?? { address, state: "live" }, ...safeData, address };
      if (isRecord(next.labels)) next.labels = { ...next.labels };
    }
    liveTerminals.set(address, next);
    rebuildUnifiedSnapshot(`unified-${type}`);
    if (type === "finished" || type === "removed") reclaimSessions();
    if (["created", "restarted", "finished", "removed", "status", "turn"].includes(type)) scheduleDeliveryFromUnified();
  }
  function findUnifiedTerminal(id) {
    const direct = liveTerminals.get(id);
    if (direct) return direct;
    for (const raw of liveTerminals.values()) {
      if (typeof raw.name === "string" && raw.name === id) return raw;
    }
    return null;
  }
  async function terminalGetViaClient(id) {
    if (!unifiedClient || !unifiedClient.isSubscribed()) return null;
    const raw = await unifiedClient.request("terminal.get", { terminal: id }, { timeoutMs: 2500 });
    return isRecord(raw) ? raw : null;
  }
  function rpcKindStatus(kind) {
    if (kind === "not_found") return 404;
    if (kind === "unavailable") return 503;
    if (kind === "invalid_params" || kind === "machine_unknown") return 400;
    if (kind === "finished" || kind === "live") return 409;
    return 502;
  }
  function rpcErrorStatus(error) {
    return rpcKindStatus(error.kind);
  }
  function isUnsentRequestError(error) {
    return error instanceof HcRequestError && error.delivery === "unsent";
  }
  function unknownOutcomeError(error, operation) {
    const detail = error instanceof Error ? error.message : String(error);
    return Object.assign(new Error(`${detail}; ${operation} outcome unknown`), { statusCode: 502 });
  }
  function httpErrorFromRpc(error) {
    return Object.assign(new Error(error.message), { statusCode: rpcErrorStatus(error) });
  }
  async function lookupUnifiedTerminalOrFallback(id) {
    if (unifiedClient?.isSubscribed()) {
      const cached = findUnifiedTerminal(id);
      if (cached) return cached;
      try {
        return await terminalGetViaClient(id);
      } catch (error) {
        if (error instanceof HcRpcError) {
          if (error.kind === "not_found") return null;
          throw httpErrorFromRpc(error);
        }
        if (!hcAvailable({ ...hcOptions, timeout: 2e3 })) {
          throw Object.assign(new Error("hc unavailable"), { statusCode: 503 });
        }
        return hcGetTerminal(id, { ...hcOptions, timeout: 2e3 });
      }
    }
    return hcGetTerminal(id, { ...hcOptions, timeout: 2e3 });
  }
  function assertManageableLabels(raw) {
    const labels = isRecord(raw.labels) ? raw.labels : {};
    if (labels.kind === "board" || labels.kind === "board-link") {
      const message = labels.kind === "board-link" ? "Board link terminals cannot be managed through the board API" : "The board terminal cannot be managed through the board API";
      throw Object.assign(new Error(message), { statusCode: 403 });
    }
  }
  async function resolveManageableTerminal(idValue) {
    const id = validateTerminalId(idValue);
    if (id.includes("/")) {
      throw Object.assign(new Error("Remote terminals are not managed by this board"), { statusCode: 400 });
    }
    const raw = unifiedMode ? await lookupUnifiedTerminalOrFallback(id) : hcGetTerminal(id, { ...hcOptions, timeout: 2e3 });
    if (!raw) throw Object.assign(new Error("Terminal not found"), { statusCode: 404 });
    assertManageableLabels(raw);
    return { id, raw };
  }
  function scheduleRefresh(delay = 75) {
    if (refreshPending || stopped) return;
    refreshPending = true;
    refreshTimer = setTimeout(() => {
      refreshPending = false;
      refreshTimer = null;
      refreshTerminals("events");
    }, delay);
    refreshTimer.unref?.();
  }
  function startHcEvents() {
    if (stopped || !hcEnabled || !existsSync6(join6(home, ".herdr-bots"))) return;
    try {
      const child = spawn3("hc", ["events", "--json"], {
        env,
        stdio: ["ignore", "pipe", "ignore"]
      });
      hcEventsChild = child;
      hcEventsAlive = true;
      child.on("error", () => {
        hcEventsAlive = false;
        if (hcEventsChild === child) hcEventsChild = null;
        scheduleRefresh();
      });
      child.on("exit", () => {
        hcEventsAlive = false;
        if (hcEventsChild === child) hcEventsChild = null;
        scheduleRefresh();
      });
      if (child.stdout) {
        const lines = createInterface({ input: child.stdout });
        lines.on("line", (line) => {
          if (!line.trim()) return;
          reclaimSessions();
          scheduleRefresh();
        });
      }
    } catch {
      hcEventsAlive = false;
    }
  }
  function processOnce() {
    for (const workspace of [...workspaces]) {
      let items;
      try {
        items = listBoardItems(workspace);
      } catch {
        continue;
      }
      for (const item of items) {
        if (item.status !== "answered") continue;
        if (item.delivery?.status !== "delivering") continue;
        let updated;
        try {
          updated = tryDeliverBoardItem(workspace, item.id, { env, hc: hcEnabled });
        } catch {
          continue;
        }
        if (updated.delivery.status !== item.delivery.status || updated.delivery.attempts !== item.delivery.attempts || updated.delivery.deliveredAt !== item.delivery.deliveredAt || updated.delivery.error !== item.delivery.error) {
          broadcastItems();
        }
      }
    }
  }
  function processDeliveries() {
    if (stopped) return;
    if (deliveryRunning) {
      deliveryQueued = true;
      return;
    }
    deliveryRunning = true;
    try {
      do {
        deliveryQueued = false;
        processOnce();
      } while (deliveryQueued && !stopped);
    } finally {
      deliveryRunning = false;
    }
  }
  function isAuthorized(req) {
    const header = req.headers.authorization;
    if (typeof header === "string" && header.startsWith("Bearer ")) {
      if (tokenEquals(header.slice(7).trim(), token)) return true;
    }
    const cookies = parseCookies(req.headers.cookie);
    const cookieToken = cookies.get("bots_board_token");
    return Boolean(cookieToken && tokenEquals(cookieToken, token));
  }
  function allowedOrigins(req) {
    const allowed = /* @__PURE__ */ new Set();
    if (req.headers.host) {
      try {
        allowed.add(new URL(`http://${req.headers.host}`).origin);
      } catch {
      }
    }
    if (publicUrl) {
      try {
        allowed.add(new URL(publicUrl).origin);
      } catch {
      }
    }
    return allowed;
  }
  function csrfAllowed(req) {
    const origin = req.headers.origin;
    if (typeof origin === "string" && origin) {
      let originNorm;
      try {
        originNorm = new URL(origin).origin;
      } catch {
        return false;
      }
      if (!allowedOrigins(req).has(originNorm)) return false;
    }
    const site = req.headers["sec-fetch-site"];
    if (typeof site === "string" && site) {
      const normalized = site.toLowerCase();
      if (normalized !== "same-origin" && normalized !== "none") return false;
    }
    return true;
  }
  function validateTerminalId(id) {
    if (typeof id !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(id)) {
      throw Object.assign(new Error("Invalid terminal id"), { statusCode: 400 });
    }
    return id;
  }
  function registerWorkspace(rawHome) {
    if (typeof rawHome !== "string" || !rawHome.trim() || rawHome.includes("\0")) {
      throw Object.assign(new Error("Expected a non-empty workspace path"), { statusCode: 400 });
    }
    const candidate = resolve6(rawHome.trim());
    let real;
    try {
      real = realpathSync4(candidate);
    } catch {
      throw Object.assign(new Error(`Workspace directory not found: ${candidate}`), { statusCode: 400 });
    }
    if (!statSync4(real).isDirectory()) {
      throw Object.assign(new Error(`Workspace is not a directory: ${real}`), { statusCode: 400 });
    }
    const existing = findRegistered(real);
    if (!existing) {
      workspaces.push(real);
      persistWorkspaces();
      broadcastWorkspaces();
    }
    return existing ?? real;
  }
  async function handleRequest(req, res) {
    const method = (req.method ?? "GET").toUpperCase();
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const pathname = url.pathname;
    if (pathname === "/api/health") {
      if (method !== "GET") {
        sendJson(res, 405, { error: "method not allowed" });
        return;
      }
      const lifecycle = lifecycleSnapshot();
      sendJson(res, 200, {
        ok: true,
        pid: process.pid,
        home,
        port: actualPort,
        ...lifecycle,
        lifecycle
      });
      return;
    }
    if (pathname === "/" || pathname === "/index.html") {
      if (method !== "GET" && method !== "HEAD") {
        sendText(res, 405, "Method not allowed\n");
        return;
      }
      const queryToken = url.searchParams.get("token");
      if (queryToken !== null) {
        if (!tokenEquals(queryToken, token)) {
          sendText(res, 401, "Invalid board token\n");
          return;
        }
        const cookie = `bots_board_token=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/`;
        res.writeHead(302, {
          Location: "/",
          "Set-Cookie": cookie,
          "Cache-Control": "no-store",
          "Referrer-Policy": "no-referrer"
        });
        res.end();
        return;
      }
      if (!isAuthorized(req)) {
        sendText(res, 401, 'Board authorization required. Open the direct URL printed by "bots board" or "bots ask".\n');
        return;
      }
      serveAsset(res, "index.html");
      return;
    }
    if (pathname === "/app.js" || pathname === "/styles.css") {
      if (method !== "GET" && method !== "HEAD") {
        sendText(res, 405, "Method not allowed\n");
        return;
      }
      serveAsset(res, pathname === "/app.js" ? "app.js" : "styles.css");
      return;
    }
    if (!pathname.startsWith("/api/")) {
      sendText(res, 404, "Not found\n");
      return;
    }
    if (!isAuthorized(req)) {
      sendJson(res, 401, { error: "unauthorized" });
      return;
    }
    const mutating = method === "POST" || method === "PUT" || method === "PATCH" || method === "DELETE";
    if (mutating && !csrfAllowed(req)) {
      sendJson(res, 403, { error: "forbidden" });
      return;
    }
    try {
      if (pathname === "/api/workspaces" && method === "GET") {
        sendJson(res, 200, { hostHome: home, workspaces: [...workspaces] });
        return;
      }
      if (pathname === "/api/workspaces/register" && method === "POST") {
        const body = await readJsonBody(req);
        registerWorkspace(body.home);
        if (body.persist === true) persistInstance();
        broadcastItems();
        sendJson(res, 200, { hostHome: home, workspaces: [...workspaces], autoShutdown, activeSessions: sessions.size });
        setImmediate(() => processDeliveries());
        return;
      }
      if (pathname === "/api/sessions/acquire" && method === "POST") {
        const body = await readJsonBody(req);
        const sessionId = validateSessionId(body.sessionId);
        if (typeof body.home !== "string" || !body.home.trim() || body.home.includes("\0")) {
          throw Object.assign(new Error("Expected a non-empty home path"), { statusCode: 400 });
        }
        let pid;
        if (body.pid !== void 0 && body.pid !== null) {
          if (typeof body.pid !== "number" || !Number.isInteger(body.pid) || body.pid <= 0) {
            throw Object.assign(new Error("pid must be a positive integer"), { statusCode: 400 });
          }
          pid = body.pid;
        }
        let hcTerminal = null;
        if (body.hcTerminal !== void 0 && body.hcTerminal !== null) {
          if (typeof body.hcTerminal !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._/:-]*$/.test(body.hcTerminal)) {
            throw Object.assign(new Error("Invalid hcTerminal"), { statusCode: 400 });
          }
          hcTerminal = body.hcTerminal;
        }
        let bot = null;
        if (body.bot !== void 0 && body.bot !== null) {
          if (typeof body.bot !== "string" || !body.bot.trim() || body.bot.includes("\0")) {
            throw Object.assign(new Error("Invalid bot name"), { statusCode: 400 });
          }
          bot = body.bot.trim();
        }
        const lease = {
          sessionId,
          ...pid !== void 0 ? { pid } : {},
          hcTerminal,
          home: resolve6(body.home.trim()),
          bot,
          acquiredAt: nowIso()
        };
        sessions.set(sessionId, lease);
        everAcquired = true;
        clearIdleShutdown();
        publishLifecycle();
        sendJson(res, 200, { ok: true, sessionId, activeSessions: sessions.size, autoShutdown });
        return;
      }
      if (pathname === "/api/sessions/release" && method === "POST") {
        const body = await readJsonBody(req);
        const sessionId = validateSessionId(body.sessionId);
        sessions.delete(sessionId);
        scheduleIdleShutdown();
        publishLifecycle();
        sendJson(res, 200, { ok: true, sessionId, activeSessions: sessions.size, autoShutdown });
        return;
      }
      if (pathname === "/api/lifecycle/persist" && method === "POST") {
        persistInstance();
        sendJson(res, 200, { ok: true, autoShutdown, activeSessions: sessions.size });
        return;
      }
      if (pathname === "/api/items" && method === "GET") {
        const filterHome = url.searchParams.get("home");
        let items = collectItems();
        if (filterHome) {
          const registered = findRegistered(filterHome);
          items = registered ? items.filter((item) => sameWorkspace(item.home, registered)) : [];
        }
        sendJson(res, 200, { hostHome: home, workspaces: [...workspaces], items, lifecycle: lifecycleSnapshot() });
        return;
      }
      if (pathname === "/api/items/submit" && method === "POST") {
        const body = await readJsonBody(req);
        const registered = typeof body.home === "string" ? findRegistered(body.home) : null;
        if (!registered) {
          sendJson(res, 400, { error: "workspace not registered" });
          return;
        }
        if (typeof body.id !== "string" || !body.id) {
          sendJson(res, 400, { error: "missing item id" });
          return;
        }
        let item;
        try {
          item = saveBoardAnswers(registered, body.id, body.answers);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          const status = /not found/i.test(message) ? 404 : 400;
          sendJson(res, status, { error: message });
          return;
        }
        broadcastItems();
        sendJson(res, 200, { item, saved: true });
        setImmediate(() => processDeliveries());
        return;
      }
      if (pathname === "/api/items/deliver" && method === "POST") {
        const body = await readJsonBody(req);
        const registered = typeof body.home === "string" ? findRegistered(body.home) : null;
        if (!registered) {
          sendJson(res, 400, { error: "workspace not registered" });
          return;
        }
        if (typeof body.id !== "string" || !body.id) {
          sendJson(res, 400, { error: "missing item id" });
          return;
        }
        let item;
        try {
          item = readBoardItem(registered, body.id);
        } catch {
          sendJson(res, 404, { error: "item not found" });
          return;
        }
        if (item.status !== "answered") {
          sendJson(res, 409, { error: "item has not been answered yet" });
          return;
        }
        if (body.replyTo !== void 0) {
          if (typeof body.replyTo !== "string" || !body.replyTo.trim() || !/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(body.replyTo.trim())) {
            sendJson(res, 400, { error: "invalid replyTo terminal" });
            return;
          }
          item = {
            ...item,
            delivery: {
              status: "delivering",
              target: body.replyTo.trim(),
              attempts: item.delivery?.attempts ?? 0
            }
          };
        } else {
          item = {
            ...item,
            delivery: {
              status: "delivering",
              target: item.delivery?.target ?? item.replyTo ?? null,
              attempts: item.delivery?.attempts ?? 0
            }
          };
        }
        const updated = writeBoardItem(registered, item);
        broadcastItems();
        sendJson(res, 200, { item: updated });
        setImmediate(() => processDeliveries());
        return;
      }
      if (pathname === "/api/items/file" && method === "GET") {
        const homeParam = url.searchParams.get("home");
        const idParam = url.searchParams.get("id");
        const fileParam = url.searchParams.get("path");
        const registered = homeParam ? findRegistered(homeParam) : null;
        if (!registered || !idParam || !fileParam) {
          sendJson(res, 400, { error: "missing file preview parameters" });
          return;
        }
        let item;
        try {
          item = readBoardItem(registered, idParam);
        } catch {
          sendJson(res, 404, { error: "item not found" });
          return;
        }
        if (!item.files.includes(fileParam)) {
          sendJson(res, 403, { error: "file is not in the item whitelist" });
          return;
        }
        let canonical;
        try {
          canonical = realpathSync4(fileParam);
        } catch {
          sendJson(res, 404, { error: "file not found" });
          return;
        }
        if (canonical !== fileParam || !item.files.includes(canonical)) {
          sendJson(res, 403, { error: "file path is no longer permitted" });
          return;
        }
        let info;
        try {
          info = statSync4(canonical);
        } catch {
          sendJson(res, 404, { error: "file not found" });
          return;
        }
        if (!info.isFile()) {
          sendJson(res, 403, { error: "not a regular file" });
          return;
        }
        if (info.size > BOARD_PREVIEW_LIMIT) {
          sendJson(res, 413, { error: "file too large", limit: BOARD_PREVIEW_LIMIT });
          return;
        }
        const content = readFileSync6(canonical, "utf8");
        sendJson(res, 200, { path: canonical, content, size: info.size });
        return;
      }
      if (pathname === "/api/terminals" && method === "GET") {
        const snapshot = refreshTerminals("api");
        const scope = url.searchParams.get("scope") === "all" ? "all" : "current";
        const terminals = scope === "all" ? snapshot.terminals : snapshot.terminals.filter((terminal) => terminal.workspaceMatch);
        sendJson(res, 200, {
          available: snapshot.available,
          events: snapshot.events,
          hostHome: home,
          scope,
          total: snapshot.terminals.length,
          terminals,
          updatedAt: snapshot.updatedAt
        });
        return;
      }
      if (pathname === "/api/terminals/stream" && method === "GET") {
        let writeEvent2 = function(event, payload) {
          if (cleaned || res.destroyed || res.writableEnded || res.writableFinished) return false;
          try {
            res.write(`event: ${event}
data: ${JSON.stringify(payload)}

`);
            return true;
          } catch {
            teardown2();
            return false;
          }
        }, teardown2 = function(closeResponse = false) {
          if (cleaned) return;
          cleaned = true;
          if (heartbeat) {
            clearInterval(heartbeat);
            heartbeat = null;
          }
          if (killTimer) {
            clearTimeout(killTimer);
            killTimer = null;
          }
          if (session) terminalStreams.delete(session);
          if (streamId) interactiveStreams.delete(streamId);
          req.removeListener("close", onRequestClose2);
          res.removeListener("close", onResponseClose2);
          res.removeListener("error", onResponseError2);
          if (closeResponse && !res.writableEnded) {
            try {
              res.end();
            } catch {
            }
          }
        }, stopObserveChild2 = function() {
          const proc = child;
          if (!proc || proc.exitCode !== null || proc.signalCode !== null) return Promise.resolve();
          if (stopPromise) return stopPromise;
          stopPromise = new Promise((resolveStop) => {
            let settled = false;
            const settle = () => {
              if (settled) return;
              settled = true;
              if (killTimer) {
                clearTimeout(killTimer);
                killTimer = null;
              }
              if (settleTimer) {
                clearTimeout(settleTimer);
                settleTimer = null;
              }
              proc.removeListener("exit", settle);
              proc.removeListener("error", settle);
              resolveStop();
            };
            proc.once("exit", settle);
            proc.once("error", settle);
            try {
              proc.kill("SIGTERM");
            } catch {
              settle();
              return;
            }
            killTimer = setTimeout(() => {
              killTimer = null;
              try {
                if (proc.exitCode === null && proc.signalCode === null) proc.kill("SIGKILL");
              } catch {
              }
              settleTimer = setTimeout(settle, 500);
              settleTimer.unref?.();
            }, observerKillGraceMs);
            killTimer.unref?.();
          });
          return stopPromise;
        }, stopInteractiveChild2 = function() {
          const activeSession = framed;
          if (!activeSession || !interactiveSession) return Promise.resolve();
          if (interactiveStopPromise) return interactiveStopPromise;
          const promise = activeSession.terminate({
            detachWaitMs: interactiveRemoteClosed ? 0 : interactiveDetachGraceMs,
            killGraceMs: observerKillGraceMs
          }).catch(() => void 0);
          interactiveStopPromise = promise;
          trackInteractiveClosure(promise);
          return promise;
        }, stopChild2 = function() {
          if (unifiedAttach) {
            const active = unifiedAttach;
            if (!active.isDetached && !active.isRemoteClosed) active.detach();
            return Promise.resolve();
          }
          return framed ? stopInteractiveChild2() : stopObserveChild2();
        }, onRequestClose2 = function() {
          teardown2();
          void stopChild2();
        }, onResponseClose2 = function() {
          teardown2();
          void stopChild2();
        }, onResponseError2 = function() {
          teardown2();
          void stopChild2();
        }, onObserveStdout2 = function(chunk) {
          if (!writeEvent2("chunk", { data: chunk.toString("base64") })) {
            teardown2();
            void stopChild2();
          }
        }, onObserveError2 = function() {
          if (cleaned) return;
          writeEvent2("end", { id, reason: "observer-error" });
          teardown2(true);
          void stopChild2();
        }, onObserveClose2 = function(code) {
          if (cleaned) return;
          const reason = code === 0 ? "finished" : "observer-exit";
          writeEvent2("end", { id, reason });
          teardown2(true);
        }, onUnifiedObserveClose2 = function(info) {
          if (cleaned) return;
          const payload = isRecord(info) ? info : {};
          const graceful = payload.graceful === true;
          const code = typeof payload.code === "number" ? payload.code : null;
          const reason = graceful || code === 0 ? "finished" : "observer-exit";
          writeEvent2("end", { id, reason });
          teardown2(true);
          void stopChild2();
        }, onUnifiedObserveError2 = function() {
          if (cleaned) return;
          writeEvent2("end", { id, reason: "observer-error" });
          teardown2(true);
          void stopChild2();
        }, onSessionData2 = function(chunk) {
          if (!writeEvent2("chunk", { data: chunk.toString("base64") })) {
            teardown2();
            void stopChild2();
          }
        }, onSessionResize2 = function(size) {
          if (cleaned) return;
          if (!writeEvent2("size", { id, cols: size.cols, rows: size.rows })) {
            teardown2();
            void stopChild2();
          }
        }, onSessionClose2 = function(info) {
          if (cleaned) return;
          interactiveRemoteClosed = true;
          const payload = isRecord(info) ? info : {};
          const graceful = payload.graceful === true;
          const code = typeof payload.code === "number" ? payload.code : null;
          const reason = graceful || code === 0 ? "finished" : "interactive-exit";
          writeEvent2("end", { id, reason });
          teardown2(true);
          void stopChild2();
        }, onSessionError2 = function() {
          if (cleaned) return;
          interactiveFailed = true;
          writeEvent2("end", { id, reason: "interactive-error" });
          teardown2(true);
          void stopChild2();
        };
        var writeEvent = writeEvent2, teardown = teardown2, stopObserveChild = stopObserveChild2, stopInteractiveChild = stopInteractiveChild2, stopChild = stopChild2, onRequestClose = onRequestClose2, onResponseClose = onResponseClose2, onResponseError = onResponseError2, onObserveStdout = onObserveStdout2, onObserveError = onObserveError2, onObserveClose = onObserveClose2, onUnifiedObserveClose = onUnifiedObserveClose2, onUnifiedObserveError = onUnifiedObserveError2, onSessionData = onSessionData2, onSessionResize = onSessionResize2, onSessionClose = onSessionClose2, onSessionError = onSessionError2;
        const id = validateTerminalId(url.searchParams.get("id"));
        const rawHistory = url.searchParams.get("history");
        const parsedHistory = rawHistory === null || rawHistory.trim() === "" ? 200 : Number(rawHistory);
        const history = Number.isFinite(parsedHistory) ? Math.max(0, Math.min(2e3, Math.floor(parsedHistory))) : 200;
        const rawMode = url.searchParams.get("mode");
        let requestedMode;
        if (rawMode === null || rawMode === "" || rawMode === "observe") requestedMode = "observe";
        else if (rawMode === "interactive") requestedMode = "interactive";
        else {
          sendJson(res, 400, { error: "Invalid stream mode" });
          return;
        }
        const queryCols = parseBoundedQueryInt(url.searchParams.get("cols"), 2, 500, "cols");
        const queryRows = parseBoundedQueryInt(url.searchParams.get("rows"), 1, 300, "rows");
        if (!hcEnabled) {
          sendJson(res, 503, { error: "hc unavailable" });
          return;
        }
        let detail = null;
        if (unifiedMode) {
          let raw = null;
          if (unifiedClient?.isSubscribed()) {
            raw = findUnifiedTerminal(id);
            if (!raw) {
              try {
                raw = await terminalGetViaClient(id);
              } catch (error) {
                if (error instanceof HcRpcError) throw httpErrorFromRpc(error);
                sendJson(res, 502, { error: error instanceof Error ? error.message : String(error) });
                return;
              }
            }
          } else {
            const fallback = hcRun(["get", id, "--json"], { ...hcOptions, timeout: 3e3 });
            if (fallback.error) {
              const code = fallback.error.code;
              sendJson(res, code === "ENOENT" ? 503 : 502, { error: code === "ENOENT" ? "hc unavailable" : "hc get failed" });
              return;
            }
            if (fallback.status !== 0) {
              sendJson(res, 404, { error: "Terminal not found" });
              return;
            }
            try {
              const parsed = JSON.parse(fallback.stdout);
              if (isRecord(parsed)) raw = parsed;
            } catch {
              raw = null;
            }
          }
          if (!raw) {
            sendJson(res, 404, { error: "Terminal not found" });
            return;
          }
          detail = raw;
        } else {
          const detailResult = hcRun(["get", id, "--json"], { ...hcOptions, timeout: 3e3 });
          if (detailResult.error) {
            const code = detailResult.error.code;
            sendJson(res, code === "ENOENT" ? 503 : 502, { error: code === "ENOENT" ? "hc unavailable" : "hc get failed" });
            return;
          }
          if (detailResult.status !== 0) {
            sendJson(res, 404, { error: "Terminal not found" });
            return;
          }
          try {
            const parsed = JSON.parse(detailResult.stdout);
            if (isRecord(parsed)) detail = parsed;
          } catch {
          }
          if (!detail) {
            sendJson(res, 502, { error: "hc get failed" });
            return;
          }
        }
        const state = typeof detail.state === "string" ? detail.state : "unknown";
        const dimensions = terminalDimensions({}, detail);
        const targetCols = dimensions.cols ?? 80;
        const targetRows = dimensions.rows ?? 24;
        const interactiveCols = queryCols ?? targetCols;
        const interactiveRows = queryRows ?? targetRows;
        res.writeHead(200, {
          ...SSE_HEADERS,
          "X-Content-Type-Options": "nosniff",
          "X-Frame-Options": "DENY",
          "Referrer-Policy": "no-referrer"
        });
        if (state !== "live") {
          res.write(`event: meta
data: ${JSON.stringify({ id, mode: "snapshot", cols: dimensions.cols, rows: dimensions.rows, state })}

`);
          res.write(`event: end
data: ${JSON.stringify({ id, reason: "finished" })}

`);
          res.end();
          return;
        }
        let fallbackReason = null;
        let framed = null;
        let attached = null;
        let unifiedAttach = null;
        let unifiedAttachRole = null;
        let streamAborted = false;
        let cancelConnect = null;
        const onEarlyAbort = () => {
          streamAborted = true;
          if (cancelConnect) void cancelConnect();
        };
        req.once("close", onEarlyAbort);
        req.once("aborted", onEarlyAbort);
        res.once("close", onEarlyAbort);
        res.once("error", onEarlyAbort);
        const removeEarlyAbort = () => {
          req.removeListener("close", onEarlyAbort);
          req.removeListener("aborted", onEarlyAbort);
          res.removeListener("close", onEarlyAbort);
          res.removeListener("error", onEarlyAbort);
        };
        if (req.destroyed || res.destroyed || res.writableEnded || res.writableFinished) streamAborted = true;
        const unifiedSubscribedNow = Boolean(unifiedClient && unifiedClient.isSubscribed());
        const unifiedInitialPending = Boolean(!unifiedMode && unifiedClient && unifiedClient.currentState() === "connecting" && requestedMode === "interactive");
        const useUnifiedAttach = unifiedSubscribedNow || unifiedInitialPending;
        if (requestedMode === "interactive") {
          let manageable = false;
          try {
            await resolveManageableTerminal(id);
            manageable = true;
          } catch (error) {
            fallbackReason = error instanceof Error ? error.message : String(error);
          }
          if (manageable && !streamAborted && !stopped) {
            if (useUnifiedAttach && unifiedClient) {
              const clientRef = unifiedClient;
              const controller2 = new AbortController();
              let attachPromise = null;
              let cancelPromise = null;
              const cancelCandidate = () => {
                if (!cancelPromise) {
                  cancelPromise = trackInteractiveClosure((async () => {
                    controller2.abort();
                    await attachPromise?.catch(() => void 0);
                  })());
                }
                return cancelPromise;
              };
              const connectEntry = { cancel: cancelCandidate };
              activeInteractiveConnects.add(connectEntry);
              cancelConnect = cancelCandidate;
              try {
                attachPromise = clientRef.attach({
                  terminal: id,
                  cols: interactiveCols,
                  rows: interactiveRows,
                  history,
                  observe: false,
                  resizeNotifications: true
                }, { signal: controller2.signal });
                unifiedAttach = await attachPromise;
                unifiedAttachRole = "interactive";
              } catch (error) {
                if (!streamAborted && !stopped) {
                  fallbackReason = error instanceof Error ? error.message : String(error);
                }
                unifiedAttach = null;
                unifiedAttachRole = null;
              } finally {
                activeInteractiveConnects.delete(connectEntry);
                cancelConnect = null;
              }
            } else {
              const candidate = new HcFramedAttachSession({ env });
              let cancelPromise = null;
              const cancelCandidate = () => {
                if (!cancelPromise) {
                  cancelPromise = trackInteractiveClosure(candidate.terminate({
                    detachWaitMs: interactiveDetachGraceMs,
                    killGraceMs: observerKillGraceMs
                  }).catch(() => void 0));
                }
                return cancelPromise;
              };
              const connectEntry = { cancel: cancelCandidate };
              activeInteractiveConnects.add(connectEntry);
              cancelConnect = cancelCandidate;
              try {
                attached = await candidate.attach({
                  terminal: id,
                  cols: interactiveCols,
                  rows: interactiveRows,
                  history,
                  observe: false,
                  resizeNotifications: true
                });
                framed = candidate;
              } catch (error) {
                await cancelCandidate();
                fallbackReason = error instanceof Error ? error.message : String(error);
                framed = null;
                attached = null;
              } finally {
                activeInteractiveConnects.delete(connectEntry);
                cancelConnect = null;
              }
            }
          }
        } else if (unifiedSubscribedNow && unifiedClient && !streamAborted && !stopped) {
          const clientRef = unifiedClient;
          const controller2 = new AbortController();
          let attachPromise = null;
          let cancelPromise = null;
          const cancelCandidate = () => {
            if (!cancelPromise) {
              cancelPromise = trackInteractiveClosure((async () => {
                controller2.abort();
                await attachPromise?.catch(() => void 0);
              })());
            }
            return cancelPromise;
          };
          const connectEntry = { cancel: cancelCandidate };
          activeInteractiveConnects.add(connectEntry);
          cancelConnect = cancelCandidate;
          try {
            attachPromise = clientRef.attach({
              terminal: id,
              cols: targetCols,
              rows: targetRows,
              history,
              observe: true,
              resizeNotifications: false
            }, { signal: controller2.signal });
            unifiedAttach = await attachPromise;
            unifiedAttachRole = "observe";
          } catch {
            unifiedAttach = null;
            unifiedAttachRole = null;
          } finally {
            activeInteractiveConnects.delete(connectEntry);
            cancelConnect = null;
          }
        }
        removeEarlyAbort();
        if (streamAborted || stopped || req.destroyed || res.destroyed || res.writableEnded || res.writableFinished) {
          if (unifiedAttach) {
            const active = unifiedAttach;
            unifiedAttach = null;
            unifiedAttachRole = null;
            try {
              active.detach();
            } catch {
            }
          }
          if (framed) {
            await trackInteractiveClosure(framed.terminate({
              detachWaitMs: interactiveDetachGraceMs,
              killGraceMs: observerKillGraceMs
            }).catch(() => void 0));
            framed = null;
            attached = null;
          }
          return;
        }
        const hasInteractiveSource = Boolean(framed && attached) || Boolean(unifiedAttach && unifiedAttachRole === "interactive");
        const streamId = hasInteractiveSource ? randomBytes2(16).toString("base64url") : null;
        const interactiveMetaCols = unifiedAttach && unifiedAttachRole === "interactive" ? unifiedAttach.cols : attached?.cols ?? interactiveCols;
        const interactiveMetaRows = unifiedAttach && unifiedAttachRole === "interactive" ? unifiedAttach.rows : attached?.rows ?? interactiveRows;
        const liveMetaCols = unifiedAttach ? unifiedAttach.cols : targetCols;
        const liveMetaRows = unifiedAttach ? unifiedAttach.rows : targetRows;
        let cleaned = false;
        let child = null;
        let heartbeat = null;
        let killTimer = null;
        let settleTimer = null;
        let stopPromise = null;
        let interactiveStopPromise = null;
        let interactiveFailed = false;
        let interactiveRemoteClosed = false;
        let lastCols = targetCols;
        let lastRows = targetRows;
        let session = null;
        let interactiveSession = null;
        if (hasInteractiveSource && streamId && interactiveSession === null) {
          const sharedInteractive = unifiedAttachRole === "interactive" ? unifiedAttach : null;
          const perStreamInteractive = framed;
          interactiveSession = {
            streamId,
            terminalId: id,
            sendInput(dataBase64) {
              if (cleaned || interactiveFailed) return false;
              const payload = Buffer.from(dataBase64, "base64");
              if (sharedInteractive) return sharedInteractive.sendInput(payload);
              return perStreamInteractive ? perStreamInteractive.sendInput(payload) : false;
            },
            resize(nextCols, nextRows) {
              if (cleaned || interactiveFailed) return false;
              if (sharedInteractive) return sharedInteractive.sendResize(nextCols, nextRows);
              return perStreamInteractive ? perStreamInteractive.sendResize(nextCols, nextRows) : false;
            },
            async close() {
              teardown2(true);
              await stopChild2();
            }
          };
          interactiveStreams.set(streamId, interactiveSession);
          if (sharedInteractive) {
            sharedInteractive.on("data", onSessionData2);
            sharedInteractive.on("resize", onSessionResize2);
            sharedInteractive.on("close", onSessionClose2);
            sharedInteractive.on("error", onSessionError2);
          } else if (perStreamInteractive) {
            perStreamInteractive.on("data", onSessionData2);
            perStreamInteractive.on("resize", onSessionResize2);
            perStreamInteractive.on("close", onSessionClose2);
            perStreamInteractive.on("error", onSessionError2);
          }
        } else {
          session = {
            terminalId: id,
            notifySize(nextCols, nextRows) {
              if (cleaned) return;
              if (nextCols === lastCols && nextRows === lastRows) return;
              lastCols = nextCols;
              lastRows = nextRows;
              if (!writeEvent2("size", { id, cols: nextCols, rows: nextRows })) {
                teardown2();
                void stopChild2();
              }
            },
            async close() {
              teardown2(true);
              await stopChild2();
            }
          };
          terminalStreams.add(session);
          if (unifiedAttach && unifiedAttachRole === "observe") {
            unifiedAttach.on("data", onObserveStdout2);
            unifiedAttach.on("close", onUnifiedObserveClose2);
            unifiedAttach.on("error", onUnifiedObserveError2);
          }
        }
        const metaPayload = unifiedAttachRole === "interactive" || framed && streamId ? { id, streamId, mode: "interactive", cols: interactiveMetaCols, rows: interactiveMetaRows, state } : fallbackReason ? { id, mode: "live", streamId: null, cols: targetCols, rows: targetRows, state, fallbackReason } : { id, mode: "live", cols: liveMetaCols, rows: liveMetaRows, state };
        req.on("close", onRequestClose2);
        res.on("close", onResponseClose2);
        res.on("error", onResponseError2);
        try {
          res.write(`event: meta
data: ${JSON.stringify(metaPayload)}

`);
        } catch {
          teardown2(true);
          void stopChild2();
          return;
        }
        if (res.destroyed || res.writableEnded || res.writableFinished) {
          teardown2();
          void stopChild2();
          return;
        }
        heartbeat = setInterval(() => {
          if (cleaned || res.destroyed || res.writableEnded) return;
          try {
            res.write(": ping\n\n");
          } catch {
            teardown2();
            void stopChild2();
            return;
          }
          if (res.destroyed || res.writableEnded) {
            teardown2();
            void stopChild2();
          }
        }, streamHeartbeatMs);
        heartbeat.unref?.();
        if (!framed && !unifiedAttach) {
          try {
            child = spawn3("hc", ["attach", "--observe", "--history", String(history), id], {
              env,
              stdio: ["ignore", "pipe", "pipe"]
            });
          } catch {
            writeEvent2("end", { id, reason: "observer-error" });
            teardown2(true);
            return;
          }
          child.stdout?.on("data", onObserveStdout2);
          child.stderr?.on("data", () => {
          });
          child.on("error", onObserveError2);
          child.on("close", onObserveClose2);
        }
        return;
      }
      if (pathname === "/api/terminals/input" && method === "POST") {
        const body = await readJsonBody(req);
        if (typeof body.streamId !== "string" || !body.streamId.trim()) {
          sendJson(res, 400, { error: "Expected a non-empty streamId" });
          return;
        }
        const streamId = body.streamId.trim();
        const data = body.data;
        if (typeof data !== "string" || !data || data.length > MAX_TERMINAL_INPUT_BASE64 || data.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) {
          sendJson(res, 400, { error: "Expected base64 data up to 64 KiB" });
          return;
        }
        const decoded = Buffer.from(data, "base64");
        if (decoded.toString("base64") !== data || decoded.length > MAX_TERMINAL_INPUT_BYTES) {
          sendJson(res, 400, { error: "Expected base64 data up to 64 KiB" });
          return;
        }
        const stream = interactiveStreams.get(streamId);
        if (!stream) {
          sendJson(res, 404, { error: "Unknown or closed terminal stream" });
          return;
        }
        if (!stream.sendInput(data)) {
          sendJson(res, 404, { error: "Unknown or closed terminal stream" });
          return;
        }
        sendJson(res, 200, { ok: true, streamId });
        return;
      }
      if (pathname === "/api/terminals/resize" && method === "POST") {
        const body = await readJsonBody(req);
        if (typeof body.streamId !== "string" || !body.streamId.trim()) {
          sendJson(res, 400, { error: "Expected a non-empty streamId" });
          return;
        }
        const streamId = body.streamId.trim();
        const cols = body.cols;
        const rows = body.rows;
        if (typeof cols !== "number" || !Number.isInteger(cols) || cols < 2 || cols > 500 || typeof rows !== "number" || !Number.isInteger(rows) || rows < 1 || rows > 300) {
          sendJson(res, 400, { error: "Expected integer cols 2..500 and rows 1..300" });
          return;
        }
        const stream = interactiveStreams.get(streamId);
        if (!stream) {
          sendJson(res, 404, { error: "Unknown or closed terminal stream" });
          return;
        }
        if (!stream.resize(cols, rows)) {
          sendJson(res, 404, { error: "Unknown or closed terminal stream" });
          return;
        }
        sendJson(res, 200, { ok: true, streamId, cols, rows });
        return;
      }
      if (pathname === "/api/terminals/read" && method === "GET") {
        const id = validateTerminalId(url.searchParams.get("id"));
        const rawLines = Number(url.searchParams.get("lines") ?? 200);
        const lines = Number.isFinite(rawLines) ? Math.max(1, Math.min(2e3, Math.floor(rawLines))) : 200;
        if (!hcEnabled) {
          sendJson(res, 503, { error: "hc unavailable" });
          return;
        }
        if (unifiedClient?.isSubscribed()) {
          try {
            const readResult = await unifiedClient.request("terminal.read", { terminal: id, lines }, { timeoutMs: 8e3 });
            const parsed = isRecord(readResult) ? readResult : {};
            const output2 = typeof parsed.text === "string" ? parsed.text : "";
            const complete2 = parsed.complete ?? null;
            let detail2 = findUnifiedTerminal(id);
            if (!detail2) {
              try {
                detail2 = await terminalGetViaClient(id);
              } catch {
                detail2 = null;
              }
            }
            const dimensions2 = detail2 ? terminalDimensions({}, detail2) : { cols: null, rows: null };
            sendJson(res, 200, { id, output: output2, complete: complete2, cols: dimensions2.cols, rows: dimensions2.rows });
            return;
          } catch (error) {
            if (error instanceof HcRpcError) throw httpErrorFromRpc(error);
          }
        }
        const result = hcRun(["read", id, "--lines", String(lines), "--json"], { env, timeout: 8e3 });
        if (result.error || result.status !== 0) {
          sendJson(res, 502, { error: `${result.stdout ?? ""}${result.stderr ?? ""}`.trim() || "hc read failed" });
          return;
        }
        let output = result.stdout;
        let complete = null;
        try {
          const parsed = JSON.parse(result.stdout);
          if (typeof parsed.text === "string") output = parsed.text;
          complete = parsed.complete ?? null;
        } catch {
        }
        const detail = hcGetTerminal(id, { ...hcOptions, timeout: 2e3 });
        const dimensions = detail ? terminalDimensions({}, detail) : { cols: null, rows: null };
        sendJson(res, 200, { id, output, complete, cols: dimensions.cols, rows: dimensions.rows });
        return;
      }
      if ((pathname === "/api/terminals/kill" || pathname === "/api/terminals/rm") && method === "POST") {
        const body = await readJsonBody(req);
        if (!hcEnabled) {
          sendJson(res, 503, { error: "hc unavailable" });
          return;
        }
        const action = pathname.endsWith("/kill") ? "kill" : "rm";
        if (unifiedClient?.isSubscribed()) {
          try {
            const { id: id2, raw } = await resolveManageableTerminal(body.id);
            const method2 = action === "kill" ? "terminal.kill" : "terminal.rm";
            await unifiedClient.request(method2, { terminal: id2 }, { timeoutMs: 8e3 });
            const address = typeof raw.address === "string" && raw.address ? raw.address : id2;
            if (action === "kill") {
              const existing = liveTerminals.get(address) ?? raw;
              liveTerminals.set(address, { ...existing, address, state: "finished", reason: "killed", exit_code: 1, status: null });
              rebuildUnifiedSnapshot("unified-kill");
            } else {
              liveTerminals.delete(address);
              rebuildUnifiedSnapshot("unified-rm");
            }
            scheduleDeliveryFromUnified();
            sendJson(res, 200, { ok: true, action, id: id2 });
            return;
          } catch (error) {
            if (error instanceof HcRpcError) throw httpErrorFromRpc(error);
            if (error.statusCode) throw error;
            if (!isUnsentRequestError(error)) throw unknownOutcomeError(error, action);
          }
        }
        const { id } = await resolveManageableTerminal(body.id);
        const result = hcRun([action, id], { env, timeout: 8e3 });
        if (result.error || result.status !== 0) {
          sendJson(res, 502, { error: `${result.stdout ?? ""}${result.stderr ?? ""}`.trim() || `hc ${action} failed` });
          return;
        }
        setTimeout(() => refreshTerminals("after-terminal-action"), 100).unref?.();
        sendJson(res, 200, { ok: true, action, id });
        return;
      }
      if (pathname === "/api/terminals/interrupt" && method === "POST") {
        const body = await readJsonBody(req);
        if (!hcEnabled) {
          sendJson(res, 503, { error: "hc unavailable" });
          return;
        }
        const id = validateTerminalId(body.id);
        if (id.includes("/")) {
          throw Object.assign(new Error("Remote terminals are not managed by this board"), { statusCode: 400 });
        }
        const viaUnified = Boolean(unifiedClient?.isSubscribed());
        let cliAvailable = null;
        const cliAvailableOnce = () => {
          if (cliAvailable === null) cliAvailable = hcAvailable({ ...hcOptions, timeout: 2e3 });
          return cliAvailable;
        };
        if (!viaUnified && !cliAvailableOnce()) {
          sendJson(res, 503, { error: "hc unavailable" });
          return;
        }
        const { raw } = await resolveManageableTerminal(id);
        const terminalState = typeof raw.state === "string" ? raw.state : "unknown";
        if (terminalState !== "live") {
          sendJson(res, 409, { error: "Terminal is not live" });
          return;
        }
        if (viaUnified && unifiedClient) {
          try {
            const result = await unifiedClient.request("terminal.interrupt", { terminal: id, timeout: 5 }, { timeoutMs: 8e3 });
            sendJson(res, 200, { ok: true, id, result });
            return;
          } catch (error) {
            if (error instanceof HcRpcError) throw httpErrorFromRpc(error);
            if (!isUnsentRequestError(error)) throw unknownOutcomeError(error, "terminal.interrupt");
          }
        }
        if (!cliAvailableOnce()) {
          sendJson(res, 503, { error: "hc unavailable" });
          return;
        }
        const cliResult = hcRun(["interrupt", id, "--timeout", "5", "--json"], { env, timeout: 8e3 });
        if (cliResult.error) {
          const code = cliResult.error.code;
          sendJson(res, code === "ENOENT" ? 503 : 502, { error: code === "ENOENT" ? "hc unavailable" : cliResult.error.message });
          return;
        }
        let parsedResult = null;
        let parsedError = null;
        let parsedErrorKind = null;
        try {
          const parsed = JSON.parse(cliResult.stdout);
          if (isRecord(parsed)) {
            if (parsed.error !== void 0) {
              let detail = isRecord(parsed.error) && typeof parsed.error.message === "string" ? parsed.error.message : typeof parsed.error === "string" ? parsed.error : JSON.stringify(parsed.error);
              const kind = isRecord(parsed.error) && isRecord(parsed.error.data) && typeof parsed.error.data.kind === "string" ? parsed.error.data.kind : isRecord(parsed.error) && typeof parsed.error.kind === "string" ? parsed.error.kind : "";
              if (kind) parsedErrorKind = kind;
              if (kind && !detail.includes(kind)) detail = `${kind}: ${detail}`;
              parsedError = detail;
            } else {
              parsedResult = parsed;
            }
          }
        } catch {
        }
        if (cliResult.status !== 0 || parsedError) {
          const detail = parsedError ?? (`${cliResult.stdout ?? ""}${cliResult.stderr ?? ""}`.trim() || `hc interrupt exited with code ${cliResult.status}`);
          const lower = detail.toLowerCase();
          const status = parsedErrorKind ? rpcKindStatus(parsedErrorKind) : /not_found|not found/.test(lower) ? 404 : /finished|not live/.test(lower) ? 409 : /unavailable|enoent/.test(lower) ? 503 : 502;
          sendJson(res, status, { error: detail });
          return;
        }
        sendJson(res, 200, { ok: true, id, result: parsedResult ?? { raw: cliResult.stdout.trim() } });
        return;
      }
      if (pathname === "/api/events" && method === "GET") {
        res.writeHead(200, {
          ...SSE_HEADERS,
          "X-Content-Type-Options": "nosniff",
          "X-Frame-Options": "DENY",
          "Referrer-Policy": "no-referrer"
        });
        refreshTerminals("sse-initial");
        const lifecycle = lifecycleSnapshot();
        res.write(`event: ready
data: ${JSON.stringify({ pid: process.pid, home, hostHome: home, lifecycle })}

`);
        res.write(`event: workspaces
data: ${JSON.stringify({ hostHome: home, workspaces: [...workspaces] })}

`);
        res.write(`event: items
data: ${JSON.stringify({ hostHome: home, items: collectItems(), lifecycle })}

`);
        res.write(`event: terminals
data: ${JSON.stringify(terminalSnapshot)}

`);
        res.write(`event: lifecycle
data: ${JSON.stringify(lifecycle)}

`);
        sseClients.add(res);
        const heartbeat = setInterval(() => {
          try {
            res.write(": ping\n\n");
          } catch {
          }
        }, 15e3);
        heartbeat.unref?.();
        sseTimers.set(res, heartbeat);
        const cleanup = () => {
          sseClients.delete(res);
          const timer = sseTimers.get(res);
          if (timer) clearInterval(timer);
          sseTimers.delete(res);
        };
        req.on("close", cleanup);
        res.on("close", cleanup);
        res.on("error", cleanup);
        return;
      }
      if (pathname === "/api/shutdown" && method === "POST") {
        sendJson(res, 200, { ok: true, pid: process.pid, home });
        setImmediate(() => {
          void controller.stop();
        });
        return;
      }
      sendJson(res, 404, { error: "not found" });
    } catch (error) {
      const statusCode = error.statusCode ?? 500;
      const message = error instanceof Error ? error.message : String(error);
      sendJson(res, statusCode, { error: message });
    }
  }
  const controller = {
    home,
    get info() {
      return serverInfo;
    },
    async start() {
      if (httpServer) return serverInfo;
      mkdirSync3(paths.dir, { recursive: true, mode: 448 });
      mkdirSync3(paths.itemsDir, { recursive: true, mode: 448 });
      loadWorkspaces();
      persistWorkspaces();
      httpServer = createServer((req, res) => {
        void handleRequest(req, res).catch((error) => {
          const message = error instanceof Error ? error.message : String(error);
          if (!res.headersSent) sendJson(res, 500, { error: message });
          else res.end();
        });
      });
      await new Promise((resolvePromise, reject) => {
        const onError = (error) => {
          httpServer?.removeListener("listening", onListening);
          const failed = httpServer;
          httpServer = null;
          failed?.close();
          reject(error);
        };
        const onListening = () => {
          httpServer?.removeListener("error", onError);
          resolvePromise();
        };
        httpServer.once("error", onError);
        httpServer.once("listening", onListening);
        httpServer.listen(requestedPort, host);
      });
      const address = httpServer.address();
      if (address && typeof address === "object") actualPort = address.port;
      serverInfo = {
        token,
        pid: process.pid,
        host,
        port: actualPort,
        home,
        publicUrl,
        startedAt,
        url: baseUrlFor(host, actualPort, publicUrl)
      };
      atomicWriteJson(paths.serverFile, serverInfo, 384);
      if (hcEnabled) {
        const client = new HcFramedClient({
          env,
          detachWaitMs: interactiveDetachGraceMs,
          killGraceMs: observerKillGraceMs
        });
        unifiedClient = client;
        client.on("snapshot", (snapshot) => applyUnifiedSnapshot(snapshot));
        client.on("missed", (snapshot) => applyUnifiedSnapshot(snapshot));
        client.on("event", (notification) => applyUnifiedEvent(notification));
        client.on("disconnected", () => {
          unifiedSubscribed = false;
          if (!stopped) rebuildUnifiedSnapshot("unified-disconnected");
        });
        const startPromise = client.start().then(() => true, () => false);
        const started = await new Promise((resolveWait) => {
          let settled = false;
          const timer = setTimeout(() => {
            if (settled) return;
            settled = true;
            resolveWait("timeout");
          }, 300);
          timer.unref?.();
          void startPromise.then((ok) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            resolveWait(ok ? "ready" : "fallback");
          });
        });
        if (started === "timeout") {
          await client.abortInitialConnect().catch(() => void 0);
        }
      }
      if (stopped) return serverInfo;
      if (!unifiedMode) startHcEvents();
      refreshTerminals("startup");
      scheduler = setInterval(() => processDeliveries(), options.deliveryIntervalMs ?? 1e3);
      scheduler.unref?.();
      if (!unifiedMode) {
        poller = setInterval(() => refreshTerminals("poll"), options.pollIntervalMs ?? 5e3);
        poller.unref?.();
      }
      const pollMs = options.pollIntervalMs ?? 5e3;
      const graceSweepMs = Math.max(25, Math.floor(idleGraceMs / 2));
      const sweepMs = options.sessionSweepIntervalMs ?? Math.max(25, Math.min(pollMs, graceSweepMs));
      sessionSweep = setInterval(() => reclaimSessions(), sweepMs);
      sessionSweep.unref?.();
      setImmediate(() => processDeliveries());
      return serverInfo;
    },
    async stop() {
      if (stopped) return;
      stopped = true;
      if (scheduler) clearInterval(scheduler);
      if (poller) clearInterval(poller);
      if (sessionSweep) clearInterval(sessionSweep);
      if (refreshTimer) clearTimeout(refreshTimer);
      if (unifiedDeliveryTimer) clearTimeout(unifiedDeliveryTimer);
      unifiedDeliveryTimer = null;
      clearIdleShutdown();
      scheduler = null;
      poller = null;
      sessionSweep = null;
      refreshTimer = null;
      sessions.clear();
      if (hcEventsChild) {
        try {
          hcEventsChild.kill("SIGTERM");
        } catch {
        }
        hcEventsChild = null;
      }
      hcEventsAlive = false;
      const inFlightCancels = [...activeInteractiveConnects].map((entry) => entry.cancel().catch(() => void 0));
      await Promise.all([
        ...inFlightCancels,
        ...[...terminalStreams].map((session) => session.close().catch(() => void 0)),
        ...[...interactiveStreams.values()].map((session) => session.close().catch(() => void 0)),
        ...[...pendingInteractiveClosures]
      ]);
      if (unifiedClient) {
        const client = unifiedClient;
        unifiedClient = null;
        await client.close().catch(() => void 0);
      }
      unifiedSubscribed = false;
      for (const client of [...sseClients]) {
        try {
          client.end();
        } catch {
        }
        const timer = sseTimers.get(client);
        if (timer) clearInterval(timer);
        sseTimers.delete(client);
      }
      sseClients.clear();
      if (httpServer) {
        const server = httpServer;
        httpServer = null;
        await new Promise((resolvePromise) => {
          server.close(() => resolvePromise());
          server.closeAllConnections?.();
        });
      }
      const current = readBoardServerInfo(home);
      if (current && current.pid === process.pid && current.token === token) {
        rmSync2(paths.serverFile, { force: true });
      }
      try {
        const lock = JSON.parse(readFileSync6(paths.lockFile, "utf8"));
        if (lock.pid === process.pid) rmSync2(paths.lockFile, { force: true });
      } catch {
      }
      for (const hook of stopHooks.splice(0)) {
        try {
          hook();
        } catch {
        }
      }
    },
    refreshTerminals,
    processDeliveries,
    addStopHook(hook) {
      stopHooks.push(hook);
    },
    clientCount: () => sseClients.size
  };
  return controller;
}

// src/core/board-link.ts
import { createHash } from "node:crypto";
function positiveInteger(raw, fallback, name) {
  if (raw === void 0 || raw.trim() === "") return fallback;
  const trimmed = raw.trim();
  const value = Number(trimmed);
  if (!/^\d+$/.test(trimmed) || !Number.isInteger(value) || value < 1) {
    throw new Error(`Invalid ${name} "${raw}": expected a positive integer.`);
  }
  return value;
}
function sanitizeNamePart(tabId) {
  return tabId.toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^[^a-z0-9]+/, "") || "tab";
}
function boardLinkBaseName(tabId) {
  const cleaned = sanitizeNamePart(tabId);
  const base = `bots-board-${cleaned}`;
  if (base.length <= 32) return base;
  const hash = createHash("sha256").update(tabId).digest("hex").slice(0, 8);
  return `${base.slice(0, 23)}-${hash}`;
}
function liveTerminalNames(options) {
  const names2 = /* @__PURE__ */ new Set();
  const res = hcRun(["ls", "--all", "--json"], { ...options, timeout: 4e3 });
  if (res.error || res.status !== 0) return names2;
  try {
    const parsed = JSON.parse(res.stdout);
    if (!Array.isArray(parsed.terminals)) return names2;
    for (const terminal of parsed.terminals) {
      if (!isRecord(terminal)) continue;
      if (typeof terminal.name !== "string" || !terminal.name) continue;
      if (String(terminal.state ?? "live") !== "live") continue;
      names2.add(terminal.name);
    }
  } catch {
  }
  return names2;
}
function boardLinkTerminalName(tabId, options = {}) {
  const base = boardLinkBaseName(tabId);
  const live = liveTerminalNames({ env: options.env });
  if (!live.has(base)) return base;
  for (let index = 2; index < 1e4; index++) {
    const suffix = `-${index}`;
    const candidate = `${base.slice(0, 32 - suffix.length)}${suffix}`;
    if (!live.has(candidate)) return candidate;
  }
  const hash = createHash("sha256").update(`${tabId}:${Date.now()}`).digest("hex").slice(0, 6);
  return `${base.slice(0, 25)}-${hash}`;
}
function buildBoardLinkHcArgs(options) {
  const entry = options.cliEntry ?? cliEntryPath();
  const node = options.nodePath ?? process.execPath;
  const name = options.name ?? boardLinkBaseName(options.tabId);
  const args = [
    "run",
    "--bg",
    "--json",
    "--name",
    name,
    "--cwd",
    options.home,
    "--parent",
    options.tabId,
    "--no-notify",
    "--rm",
    "--label",
    "kind=board-link",
    "--label",
    `board_home=${options.hostHome}`,
    "--label",
    `board_url=${options.boardUrl}`,
    "--label",
    `session_id=${options.sessionId}`,
    "--",
    node,
    entry,
    "board",
    "--internal-link",
    "--home",
    options.home,
    "--internal-board-home",
    options.hostHome,
    "--internal-session-id",
    options.sessionId
  ];
  if (options.bot) args.push("--internal-bot", options.bot);
  return args;
}
function parseHcAddress(stdout) {
  const lines = stdout.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  for (const candidate of [...lines.reverse(), stdout]) {
    try {
      const parsed = JSON.parse(candidate);
      if (isRecord(parsed) && typeof parsed.address === "string" && parsed.address) return parsed.address;
      if (isRecord(parsed) && typeof parsed.id === "string" && parsed.id) return parsed.id;
    } catch {
    }
  }
  return null;
}
function spawnBoardLinkTerminal(options) {
  const env = options.env ?? process.env;
  const name = boardLinkTerminalName(options.tabId, { env });
  const args = buildBoardLinkHcArgs({ ...options, name });
  const result = hcRun(args, { env, timeout: 15e3 });
  if (result.error || result.status !== 0) return null;
  const id = parseHcAddress(result.stdout ?? "");
  if (!id) return null;
  return { id, name, sessionId: options.sessionId, hostHome: options.hostHome };
}
function waitUntilGone(pid, graceMs) {
  const deadline = Date.now() + graceMs;
  while (Date.now() < deadline && isPidAlive(pid)) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
  }
}
function terminateBoardLinkTerminal(link, options = {}) {
  const env = options.env ?? process.env;
  const detail = hcGetTerminal(link.id, { env, timeout: 3e3 });
  const pid = typeof detail?.pid === "number" && Number.isInteger(detail.pid) && detail.pid > 0 ? detail.pid : null;
  hcRun(["kill", link.id], { env, timeout: 5e3 });
  if (pid !== null && isPidAlive(pid)) {
    try {
      process.kill(pid, "SIGTERM");
    } catch {
    }
    waitUntilGone(pid, options.graceMs ?? 1500);
    if (isPidAlive(pid)) {
      try {
        process.kill(pid, "SIGKILL");
      } catch {
      }
    }
  }
  const info = readBoardServerInfo(link.hostHome);
  if (info) postBoardJsonSync(info, "POST", "/api/sessions/release", { sessionId: link.sessionId }, 1500);
  hcRun(["rm", link.id], { env, timeout: 4e3 });
}
function sleep(ms) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}
async function runBoardLinkMode(options) {
  const env = options.env ?? process.env;
  const home = options.home;
  const hostHome = options.hostHome;
  const pollMs = options.pollMs ?? positiveInteger(env.BOTS_BOARD_LINK_POLL_MS, 2e3, "BOTS_BOARD_LINK_POLL_MS");
  const maxMisses = options.maxMisses ?? positiveInteger(env.BOTS_BOARD_LINK_MAX_MISSES, 3, "BOTS_BOARD_LINK_MAX_MISSES");
  let info = null;
  let acquired = false;
  let finishing = false;
  let pollTimer = null;
  let resolveDone = () => void 0;
  const done = new Promise((resolvePromise) => {
    resolveDone = resolvePromise;
  });
  const finish = (code) => {
    if (finishing) return;
    finishing = true;
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    void (async () => {
      const target2 = info;
      if (target2) {
        try {
          await postBoardJson(target2, "POST", "/api/sessions/release", { sessionId: options.sessionId }, 1500);
        } catch {
        }
      }
      resolveDone(code);
    })();
  };
  process.once("SIGINT", () => finish(0));
  process.once("SIGTERM", () => finish(0));
  process.once("SIGHUP", () => finish(0));
  const deadline = Date.now() + 8e3;
  while (!finishing && Date.now() < deadline) {
    if (!info) {
      const candidate = readBoardServerInfo(hostHome);
      if (candidate && await probeBoardHealth(candidate, 1200)) info = candidate;
    }
    if (info) {
      const payload = {
        sessionId: options.sessionId,
        pid: process.pid,
        home
      };
      if (options.bot) payload.bot = options.bot;
      const ownTerminal = env.HC_TERMINAL_ID;
      if (ownTerminal) payload.hcTerminal = ownTerminal;
      const result = await postBoardJson(info, "POST", "/api/sessions/acquire", payload, 2e3);
      if (result.ok) {
        acquired = true;
        break;
      }
    }
    await sleep(150);
  }
  if (finishing) return done;
  if (!info || !acquired) {
    process.stderr.write("bots board link: target board is unavailable\n");
    return 0;
  }
  const targetInfo = info;
  const openUrl = tokenUrlFor(targetInfo);
  process.stdout.write([
    "bots-board link active",
    `board:   ${baseUrlFor(targetInfo.host, targetInfo.port, targetInfo.publicUrl)}`,
    `open:    ${openUrl}`,
    `session: ${options.sessionId}`,
    "status:  linked; board stays available while this terminal is open",
    "hint:    Ctrl+C or close this terminal to release the lease",
    ""
  ].join("\n"));
  let misses = 0;
  let checking = false;
  pollTimer = setInterval(() => {
    if (finishing || checking) return;
    checking = true;
    void probeBoardHealth(targetInfo, 1200).then((alive) => {
      checking = false;
      if (finishing) return;
      if (alive) {
        misses = 0;
        return;
      }
      misses += 1;
      if (misses >= maxMisses) finish(0);
    }).catch(() => {
      checking = false;
    });
  }, pollMs);
  return done;
}

// src/core/board-service.ts
function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}
function sleep2(ms) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}
function resolveBoardOptions(options) {
  const env = options.env ?? process.env;
  const settings = options.settings ?? resolveBoardSettings({
    home: options.home,
    env,
    host: options.host,
    port: options.port,
    publicUrl: options.publicUrl,
    publicUrlSpecified: options.publicUrl !== void 0
  });
  return {
    home: options.home,
    host: settings.host,
    port: settings.port,
    publicUrl: settings.publicUrl,
    env
  };
}
async function discoverWorkspaceBoard(home, env = process.env) {
  const settings = resolveBoardSettings({ home, env });
  return discoverBoard(home, { env, host: settings.host, port: settings.port, publicUrl: settings.publicUrl });
}
function discoveryOptions(resolved) {
  return { env: resolved.env, host: resolved.host, port: resolved.port, publicUrl: resolved.publicUrl };
}
function lifecycleFromHealth(data) {
  return {
    autoShutdown: isRecord(data) && typeof data.autoShutdown === "boolean" ? data.autoShutdown : false,
    activeSessions: isRecord(data) && typeof data.activeSessions === "number" ? data.activeSessions : 0
  };
}
function lifecycleSnapshotSync(info) {
  const response = postBoardJsonSync(info, "GET", "/api/health");
  return response.ok ? lifecycleFromHealth(response.data) : { autoShutdown: false, activeSessions: 0 };
}
function resolveBoardTarget(target2) {
  if (typeof target2 !== "string") return target2;
  return readBoardServerInfo(target2);
}
async function persistBoardInstance(target2) {
  const info = resolveBoardTarget(target2);
  if (!info) return false;
  const result = await postBoardJson(info, "POST", "/api/lifecycle/persist", {});
  return result.ok;
}
function persistBoardInstanceSync(target2) {
  const info = resolveBoardTarget(target2);
  if (!info) return false;
  return postBoardJsonSync(info, "POST", "/api/lifecycle/persist", {}).ok;
}
function acquireBoardSessionSync(target2, lease) {
  const info = resolveBoardTarget(target2);
  if (!info) return false;
  return postBoardJsonSync(info, "POST", "/api/sessions/acquire", lease).ok;
}
function releaseBoardSessionSync(target2, sessionId) {
  const info = resolveBoardTarget(target2);
  if (!info) return false;
  return postBoardJsonSync(info, "POST", "/api/sessions/release", { sessionId }).ok;
}
function runningReport(info, requestedHome, fields2) {
  return {
    running: true,
    url: info.url,
    openUrl: tokenUrlFor(info),
    pid: info.pid,
    hcTerminal: fields2.hcTerminal,
    hostHome: info.home,
    home: requestedHome,
    host: info.host,
    port: info.port,
    publicUrl: info.publicUrl,
    workspaces: fields2.workspaces,
    source: fields2.source,
    autoShutdown: fields2.autoShutdown ?? false,
    activeSessions: fields2.activeSessions ?? 0,
    ...fields2.started !== void 0 ? { started: fields2.started } : {},
    ...fields2.reused !== void 0 ? { reused: fields2.reused } : {},
    ...fields2.registered !== void 0 ? { registered: fields2.registered } : {}
  };
}
async function describeBoardInstance(info, options = { requestedHome: info.home }) {
  const hcTerminal = options.hcTerminal ?? findBoardHcTerminal(info, { env: options.env });
  let workspaces = [info.home];
  const result = await postBoardJson(info, "GET", "/api/workspaces");
  if (result.ok && isRecord(result.data) && Array.isArray(result.data.workspaces)) {
    workspaces = result.data.workspaces.filter((item) => typeof item === "string");
  }
  const health = await postBoardJson(info, "GET", "/api/health");
  const lifecycle = health.ok ? lifecycleFromHealth(health.data) : { autoShutdown: false, activeSessions: 0 };
  return runningReport(info, options.requestedHome, {
    workspaces,
    hcTerminal,
    source: options.source ?? null,
    ...lifecycle
  });
}
async function boardStatus(options) {
  const resolved = resolveBoardOptions(options);
  const { home, env, host, port, publicUrl } = resolved;
  const discovery = await discoverBoard(home, discoveryOptions(resolved));
  if (!discovery.running || !discovery.info) {
    return {
      running: false,
      url: null,
      openUrl: null,
      pid: null,
      hcTerminal: null,
      hostHome: null,
      home,
      host,
      port,
      publicUrl,
      workspaces: [],
      source: null,
      autoShutdown: false,
      activeSessions: 0,
      staleServerFile: discovery.staleServerFile ?? null
    };
  }
  return describeBoardInstance(discovery.info, {
    requestedHome: home,
    hcTerminal: discovery.hcTerminal ?? null,
    source: discovery.source ?? null,
    env
  });
}
async function registerBoardWorkspace(info, home) {
  const result = await postBoardJson(info, "POST", "/api/workspaces/register", { home });
  return result.ok;
}
function registerBoardWorkspaceSync(info, home) {
  const result = postBoardJsonSync(info, "POST", "/api/workspaces/register", { home });
  return result.ok;
}
function acquireStartLock(home, host, port) {
  const paths = boardPaths(home);
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const payload = { pid: process.pid, host, port, startedAt: (/* @__PURE__ */ new Date()).toISOString() };
      mkdirSync4(paths.dir, { recursive: true, mode: 448 });
      writeFileSync3(paths.lockFile, JSON.stringify(payload), { encoding: "utf8", flag: "wx", mode: 384 });
      return () => {
        try {
          const current = JSON.parse(readFileSync7(paths.lockFile, "utf8"));
          if (current.pid === process.pid && current.startedAt === payload.startedAt) {
            rmSync3(paths.lockFile, { force: true });
          }
        } catch {
        }
      };
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      let holder = null;
      try {
        holder = JSON.parse(readFileSync7(paths.lockFile, "utf8"));
      } catch {
        holder = null;
      }
      const started = holder?.startedAt ? Date.parse(holder.startedAt) : 0;
      const stale = !holder || typeof holder.pid !== "number" || !isPidAlive(holder.pid) || Number.isFinite(started) && Date.now() - started > 6e4;
      if (stale) {
        rmSync3(paths.lockFile, { force: true });
        continue;
      }
      return null;
    }
  }
  return null;
}
function labelForegroundTerminal(controller, info, env) {
  const terminalId = (env ?? process.env).HC_TERMINAL_ID;
  if (!terminalId || terminalId.includes("/") || !hcAvailable({ env })) return null;
  const prior = hcGetTerminal(terminalId, { env, timeout: 2e3 });
  const priorLabels = prior && isRecord(prior.labels) ? prior.labels : {};
  const keys = ["kind", "board_home", "board_port", "board_host", "board_mode"];
  const labels = [
    "label",
    terminalId,
    "kind=board",
    `board_home=${info.home}`,
    `board_port=${info.port}`,
    `board_host=${info.host}`,
    "board_mode=foreground"
  ];
  const result = hcRun(labels, { env, timeout: 3e3 });
  if (result.error || result.status !== 0) return null;
  controller.addStopHook(() => {
    const restore = keys.map((key) => {
      const previous = priorLabels[key];
      return typeof previous === "string" ? `${key}=${previous}` : `${key}=`;
    });
    hcRun(["label", terminalId, ...restore], { env, timeout: 3e3 });
  });
  return terminalId;
}
async function reuseForeground(home, info, discovery, env, persist) {
  if (persist) await persistBoardInstance(info);
  const registered = await registerBoardWorkspace(info, home);
  return {
    mode: "reuse",
    info,
    registered,
    report: await describeBoardInstance(info, {
      requestedHome: home,
      hcTerminal: discovery.hcTerminal ?? null,
      source: discovery.source ?? null,
      env
    })
  };
}
async function startBoardForeground(options) {
  const resolved = resolveBoardOptions(options);
  const { home, host, port, publicUrl, env } = resolved;
  const idleGraceMs = options.idleGraceMs ?? boardIdleGraceMs(env);
  if (!Number.isInteger(idleGraceMs) || idleGraceMs < 0) {
    throw new Error(`Invalid board idle grace "${String(options.idleGraceMs)}": expected a non-negative integer.`);
  }
  const internalAuto = Boolean(options.internalAuto);
  const persistOnReuse = !internalAuto;
  if (!options.internalServe) {
    const discovery = await discoverBoard(home, discoveryOptions(resolved));
    if (discovery.running && discovery.info) {
      return reuseForeground(home, discovery.info, discovery, env, persistOnReuse);
    }
  } else {
    const local = readBoardServerInfo(home);
    if (local && probeBoardHealthSync(local)) {
      return reuseForeground(home, local, { hcTerminal: null, source: "workspace" }, env, persistOnReuse);
    }
  }
  const release = acquireStartLock(home, host, port);
  if (!release) {
    const deadline = Date.now() + 15e3;
    while (Date.now() < deadline) {
      const local = readBoardServerInfo(home);
      if (local && probeBoardHealthSync(local)) {
        return reuseForeground(home, local, { hcTerminal: null, source: "workspace" }, env, persistOnReuse);
      }
      await sleep2(200);
    }
    throw new Error("Another board process holds the start lock and did not become healthy. Inspect .herdr-bots/runtime/board/start.lock.");
  }
  const controller = createBoardServer({
    home,
    host,
    port,
    publicUrl,
    env: options.env,
    autoShutdown: internalAuto,
    idleGraceMs
  });
  try {
    const info = await controller.start();
    const hcTerminal = options.internalServe ? null : labelForegroundTerminal(controller, info, options.env);
    return {
      mode: "serve",
      info,
      controller,
      hcTerminal,
      autoShutdown: internalAuto,
      activeSessions: 0
    };
  } catch (error) {
    release();
    if (error.code === "EADDRINUSE") {
      const deadline = Date.now() + 4e3;
      while (Date.now() < deadline) {
        const discovery = await discoverBoard(home, discoveryOptions(resolved));
        if (discovery.running && discovery.info) {
          return reuseForeground(home, discovery.info, discovery, env, persistOnReuse);
        }
        const local = readBoardServerInfo(home);
        if (local && await probeBoardHealth(local)) {
          return reuseForeground(home, local, { hcTerminal: null, source: "workspace" }, env, persistOnReuse);
        }
        await sleep2(150);
      }
      throw new Error(`Board port ${host}:${port} is already in use and no healthy board instance was discovered.`);
    }
    throw error;
  }
}
function boardHcTerminals(options) {
  const res = hcRun(["ls", "--all", "--json"], { ...options, timeout: 4e3 });
  if (res.error || res.status !== 0) return null;
  try {
    const parsed = JSON.parse(res.stdout);
    if (!Array.isArray(parsed.terminals)) return null;
    return parsed.terminals.filter((terminal) => !String(terminal.address ?? "").includes("/")).map((terminal) => ({
      address: String(terminal.address ?? ""),
      name: typeof terminal.name === "string" ? terminal.name : void 0,
      state: typeof terminal.state === "string" ? terminal.state : void 0
    }));
  } catch {
    return null;
  }
}
function cleanupFinishedBoardTerminals(options) {
  const terminals = boardHcTerminals(options);
  if (!terminals) return;
  for (const terminal of terminals) {
    if (terminal.name !== BOARD_TERMINAL_NAME) continue;
    if (terminal.state === "live") continue;
    hcRun(["rm", terminal.address], { ...options, timeout: 4e3 });
  }
}
function boardStartArgs(home, host, port, publicUrl, internalAuto, idleGraceMs) {
  return [
    cliEntryPath(),
    "board",
    "start",
    "--home",
    home,
    "--host",
    host,
    "--port",
    String(port),
    "--public-url",
    publicUrl ?? "",
    "--internal-serve",
    ...internalAuto ? ["--internal-auto"] : [],
    "--internal-idle-grace-ms",
    String(idleGraceMs)
  ];
}
function hcBackgroundArgs(home, host, port, publicUrl, internalAuto, idleGraceMs) {
  const args = [
    "run",
    "--bg",
    "--json",
    "--name",
    BOARD_TERMINAL_NAME,
    "--cwd",
    home,
    "--no-parent",
    "--outlive-parent",
    "--no-notify",
    "--rm",
    "--label",
    "kind=board",
    "--label",
    `board_home=${home}`,
    "--label",
    `board_port=${port}`,
    "--label",
    `board_host=${host}`
  ];
  if (publicUrl) args.push("--label", `board_public_url=${publicUrl}`);
  args.push("--", process.execPath, ...boardStartArgs(home, host, port, publicUrl, internalAuto, idleGraceMs));
  return args;
}
function spawnDetachedBoard(home, host, port, publicUrl, env, internalAuto, idleGraceMs) {
  const child = spawn4(
    process.execPath,
    boardStartArgs(home, host, port, publicUrl, internalAuto, idleGraceMs),
    { detached: true, stdio: "ignore", env }
  );
  child.unref();
}
function registeredWorkspacesSync(info, requestedHome) {
  const response = postBoardJsonSync(info, "GET", "/api/workspaces");
  if (response.ok && isRecord(response.data) && Array.isArray(response.data.workspaces)) {
    const list = response.data.workspaces.filter((entry) => typeof entry === "string");
    if (list.length) return list;
  }
  return [info.home, ...requestedHome !== info.home ? [requestedHome] : []];
}
function waitForLocalHealthSync(home, timeoutMs = 15e3) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const local = readBoardServerInfo(home);
    if (local && probeBoardHealthSync(local)) return local;
    sleepSync(150);
  }
  return null;
}
function syncRunningReport(info, home, fields2) {
  return runningReport(info, home, {
    ...fields2,
    ...lifecycleSnapshotSync(info),
    workspaces: registeredWorkspacesSync(info, home)
  });
}
function ensureBoardRunningSyncInternal(options) {
  const resolved = resolveBoardOptions(options);
  const { home, host, port, publicUrl, env } = resolved;
  const idleGraceMs = options.idleGraceMs ?? boardIdleGraceMs(env);
  if (!Number.isInteger(idleGraceMs) || idleGraceMs < 0) {
    throw new Error(`Invalid board idle grace "${String(options.idleGraceMs)}": expected a non-negative integer.`);
  }
  const autoManaged = Boolean(options.autoManaged);
  const hcOptions = { env };
  const discoverOptions = discoveryOptions(resolved);
  let discovery = discoverBoardSync(home, discoverOptions);
  if (discovery.running && discovery.info) {
    const hcTerminal = discovery.hcTerminal ?? (hcAvailable(hcOptions) ? findBoardHcTerminal(discovery.info, hcOptions) : null);
    if (!autoManaged) persistBoardInstanceSync(discovery.info);
    const registered2 = registerBoardWorkspaceSync(discovery.info, home);
    return syncRunningReport(discovery.info, home, {
      hcTerminal,
      source: discovery.source ?? null,
      started: false,
      reused: true,
      registered: registered2
    });
  }
  if (hcAvailable(hcOptions)) {
    let lastError = "";
    for (let attempt = 0; attempt < 5; attempt++) {
      cleanupFinishedBoardTerminals(hcOptions);
      const res = hcRun(
        hcBackgroundArgs(home, host, port, publicUrl, autoManaged, idleGraceMs),
        { env, timeout: 15e3 }
      );
      if (res.status === 0) {
        const info2 = waitForLocalHealthSync(home, 15e3);
        if (info2) {
          discovery = discoverBoardSync(home, discoverOptions);
          const hcTerminal = discovery.hcTerminal ?? findBoardHcTerminal(info2, hcOptions);
          const registered2 = registerBoardWorkspaceSync(info2, home);
          return syncRunningReport(info2, home, {
            hcTerminal,
            source: "hc",
            started: true,
            reused: false,
            registered: registered2
          });
        }
        lastError = "board terminal started but did not become healthy";
      } else {
        lastError = `${res.stdout ?? ""}${res.stderr ?? ""}`.trim() || (res.error ? res.error.message : "hc run failed");
      }
      sleepSync(300);
      discovery = discoverBoardSync(home, discoverOptions);
      if (discovery.running && discovery.info) {
        const hcTerminal = discovery.hcTerminal ?? findBoardHcTerminal(discovery.info, hcOptions);
        if (!autoManaged) persistBoardInstanceSync(discovery.info);
        const registered2 = registerBoardWorkspaceSync(discovery.info, home);
        return syncRunningReport(discovery.info, home, {
          hcTerminal,
          source: discovery.source ?? null,
          started: false,
          reused: true,
          registered: registered2
        });
      }
    }
    throw new Error(`Failed to start background board via hc: ${lastError}`);
  }
  spawnDetachedBoard(home, host, port, publicUrl, env, autoManaged, idleGraceMs);
  const info = waitForLocalHealthSync(home, 1e4);
  if (!info) throw new Error("Board process did not become healthy");
  const registered = registerBoardWorkspaceSync(info, home);
  return syncRunningReport(info, home, { hcTerminal: null, source: "process", started: true, reused: false, registered });
}
function ensureBoardRunningSync(options) {
  return ensureBoardRunningSyncInternal(options);
}
async function startBoardBackground(options) {
  return ensureBoardRunningSyncInternal(options);
}
async function stopBoard(options) {
  const resolved = resolveBoardOptions(options);
  const { home, env } = resolved;
  const hcOptions = { env };
  const discovery = await discoverBoard(home, discoveryOptions(resolved));
  let removedServerFile = null;
  if (!discovery.running || !discovery.info) {
    const stale = discovery.staleServerFile;
    if (stale && existsSync7(stale)) {
      rmSync3(stale, { force: true });
      removedServerFile = stale;
    }
    cleanupStaleLock(home);
    cleanupFinishedBoardTerminals(hcOptions);
    return {
      stopped: false,
      running: false,
      cleaned: Boolean(removedServerFile),
      hostHome: null,
      pid: null,
      removedServerFile
    };
  }
  const info = discovery.info;
  const hcTerminal = discovery.hcTerminal ?? (hcAvailable(hcOptions) ? findBoardHcTerminal(info, hcOptions) : null);
  const response = await postBoardJson(info, "POST", "/api/shutdown");
  if (!response.ok && isPidAlive(info.pid)) {
    try {
      process.kill(info.pid, "SIGTERM");
    } catch {
    }
  }
  const deadline = Date.now() + (options.stopTimeoutMs ?? 6e3);
  let alive = isPidAlive(info.pid);
  while (alive && Date.now() < deadline) {
    await sleep2(100);
    alive = isPidAlive(info.pid);
  }
  const healthy = alive ? await probeBoardHealth(info, 800) : false;
  if (alive && healthy) {
    return {
      stopped: false,
      running: true,
      cleaned: false,
      hostHome: info.home,
      pid: info.pid,
      removedServerFile: null,
      error: `Board process ${info.pid} is still running after shutdown; inspect pid ${info.pid} and retry.`
    };
  }
  const stopped = !alive;
  const local = readBoardServerInfo(info.home);
  if (local && local.pid === info.pid && local.token === info.token) {
    rmSync3(boardPaths(info.home).serverFile, { force: true });
    removedServerFile = boardPaths(info.home).serverFile;
  }
  cleanupStaleLock(info.home);
  if (home !== info.home) {
    const stale = boardPaths(home).serverFile;
    if (existsSync7(stale)) {
      rmSync3(stale, { force: true });
      removedServerFile = stale;
    }
    cleanupStaleLock(home);
  }
  if (hcTerminal) {
    const after = hcRun(["get", hcTerminal, "--json"], hcOptions);
    if (after.status === 0) {
      let detail = {};
      try {
        detail = JSON.parse(after.stdout);
      } catch {
      }
      const finished = detail.state !== "live" || detail.name === BOARD_TERMINAL_NAME && typeof detail.pid === "number" && !isPidAlive(detail.pid);
      if (finished) hcRun(["rm", hcTerminal], hcOptions);
    }
  }
  cleanupFinishedBoardTerminals(hcOptions);
  return {
    stopped,
    running: false,
    cleaned: true,
    hostHome: info.home,
    pid: info.pid,
    removedServerFile,
    ...alive ? { error: `Board process ${info.pid} is no longer healthy but still alive.` } : {}
  };
}
function cleanupStaleLock(home) {
  const lockFile = boardPaths(home).lockFile;
  try {
    const holder = JSON.parse(readFileSync7(lockFile, "utf8"));
    const started = holder.startedAt ? Date.parse(holder.startedAt) : 0;
    const stale = typeof holder.pid !== "number" || !isPidAlive(holder.pid) || Number.isFinite(started) && Date.now() - started > 6e4;
    if (stale) rmSync3(lockFile, { force: true });
  } catch {
    if (existsSync7(lockFile)) {
      try {
        rmSync3(lockFile, { force: true });
      } catch {
      }
    }
  }
}
async function boardPlanState(options) {
  const env = options.env ?? process.env;
  const settings = options.settings ?? resolveBoardSettings({
    home: options.home,
    env,
    host: options.host,
    port: options.port,
    publicUrl: options.publicUrl,
    publicUrlSpecified: options.publicUrl !== void 0,
    resolveHost: options.enabled
  });
  const { host, port, publicUrl } = settings;
  const topLevel = options.topLevel ?? true;
  const bg = options.bg ?? false;
  const reason = options.reason ?? "default";
  const herdrTab = topLevel && Boolean(options.herdrTab);
  const callerTabId = herdrTab ? env.HC_TERMINAL_ID ?? null : null;
  if (!options.enabled) {
    return {
      enabled: false,
      action: "disabled",
      running: false,
      url: null,
      hostHome: null,
      host,
      port,
      publicUrl,
      sources: options.sources ?? null,
      reason,
      topLevel,
      mount: null,
      parent: null,
      attach: false,
      attachCommand: null,
      boardParent: null,
      link: null
    };
  }
  const hcOk = hcAvailable({ env });
  const link = herdrTab && !bg && callerTabId && hcOk ? { name: boardLinkTerminalName(callerTabId, { env }), parent: callerTabId } : null;
  const mountFor = (boardTerminal, reused) => {
    if (herdrTab) {
      return { mount: "agent", parent: callerTabId };
    }
    if (topLevel) {
      if (!hcOk) return { mount: null, parent: null };
      if (reused && !boardTerminal) return { mount: null, parent: null };
      return { mount: "board", parent: boardTerminal ?? BOARD_TERMINAL_NAME };
    }
    return { mount: hcOk ? "agent" : null, parent: hcOk ? env.HC_TERMINAL_ID ?? null : null };
  };
  const discovery = await discoverBoard(options.home, { env, host, port, publicUrl });
  if (discovery.running && discovery.info) {
    const hcTerminal = discovery.hcTerminal ?? (hcOk ? findBoardHcTerminal(discovery.info, { env }) : null);
    const { mount: mount2, parent: parent2 } = mountFor(hcTerminal, true);
    const attach2 = topLevel && !herdrTab && !bg && hcOk && hcTerminal !== null;
    return {
      enabled: true,
      action: "reuse",
      running: true,
      url: baseUrlFor(discovery.info.host, discovery.info.port, discovery.info.publicUrl),
      hostHome: discovery.info.home,
      host: discovery.info.host,
      port: discovery.info.port,
      publicUrl: discovery.info.publicUrl,
      pid: discovery.info.pid,
      hcTerminal,
      source: discovery.source ?? void 0,
      sources: options.sources ?? null,
      reason,
      topLevel,
      mount: mount2,
      parent: parent2,
      attach: attach2,
      attachCommand: attach2 ? "hc attach --history 200 <id>" : null,
      boardParent: null,
      link
    };
  }
  const attach = topLevel && !herdrTab && !bg && hcOk;
  const { mount, parent } = mountFor(null, false);
  return {
    enabled: true,
    action: "will-start",
    running: false,
    url: null,
    hostHome: null,
    host,
    port,
    publicUrl,
    sources: options.sources ?? null,
    reason,
    topLevel,
    mount,
    parent,
    attach,
    attachCommand: attach ? "hc attach --history 200 <id>" : null,
    boardParent: null,
    link
  };
}

// src/commands/ask.ts
function readSpec(raw, cwd) {
  const trimmed = raw.trim();
  let text;
  let baseDir = cwd;
  if (trimmed.startsWith("{")) {
    text = trimmed;
  } else {
    const file = resolve7(cwd, trimmed);
    if (!existsSync8(file)) throw new Error(`--spec file not found: ${trimmed}`);
    text = readFileSync8(file, "utf8");
    baseDir = dirname6(file);
  }
  let parsed;
  try {
    parsed = parseJsonc(text, "ask spec");
  } catch (error) {
    throw new Error(`Invalid --spec: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Invalid --spec: expected a JSON object");
  }
  const record = parsed;
  const allowed = /* @__PURE__ */ new Set(["title", "summary", "scope", "replyTo", "fields", "files"]);
  const extra = Object.keys(record).find((key) => !allowed.has(key));
  if (extra) throw new Error(`Invalid --spec: unknown property "${extra}"`);
  for (const key of ["title", "summary", "scope", "replyTo"]) {
    if (record[key] !== void 0 && typeof record[key] !== "string") {
      throw new Error(`Invalid --spec: "${key}" must be a string`);
    }
  }
  if (record.files !== void 0 && (!Array.isArray(record.files) || record.files.some((item) => typeof item !== "string"))) {
    throw new Error('Invalid --spec: "files" must be a list of file paths');
  }
  return {
    spec: {
      title: record.title,
      summary: record.summary,
      scope: record.scope,
      replyTo: record.replyTo,
      fields: parseSpecFields(record.fields),
      files: record.files?.map((file) => resolve7(baseDir, file))
    }
  };
}
function registerAskCommand(program2) {
  addWorkspaceOption(program2.command("ask").description("Create a structured question or form item on the board and print its direct URL")).option("--title <text>", "Question title (required unless supplied by --spec)").option("--summary <text>", "Background or acceptance summary").option("--scope <slug>", "Task scope label").option("--reply-to <terminal>", "Terminal that receives [BOARD_REPLY] (default: $HC_TERMINAL_ID)").option(
    "--field <spec>",
    "Field definition name:type:label[:options][:required][:default=value] (repeatable)",
    (value, list) => [...list, value],
    []
  ).option("--spec <file-or-json>", "Full JSON form definition (file path or inline JSON object)").option(
    "--file <path>",
    "Read-only reference file attached to the card (repeatable)",
    (value, list) => [...list, value],
    []
  ).option("--json", "Output JSON", false).action(async (opts) => {
    const cwd = process.cwd();
    const specRaw = typeof opts.spec === "string" ? opts.spec : null;
    const loaded = specRaw ? readSpec(specRaw, cwd) : { spec: {} };
    const fields2 = [...loaded.spec.fields ?? []];
    const seen = new Set(fields2.map((field) => field.name));
    for (const fieldSpec of opts.field ?? []) {
      const field = parseFieldSpec(fieldSpec);
      if (seen.has(field.name)) throw new Error(`Duplicate board field "${field.name}"`);
      seen.add(field.name);
      fields2.push(field);
    }
    validateFields(fields2);
    const title = typeof opts.title === "string" && opts.title.trim() || loaded.spec.title?.trim() || "";
    if (!title) throw new Error("Missing --title (or title in --spec).");
    const summary = typeof opts.summary === "string" ? opts.summary : loaded.spec.summary ?? "";
    const scope = typeof opts.scope === "string" ? opts.scope : loaded.spec.scope ?? null;
    const replyTo = (typeof opts.replyTo === "string" ? opts.replyTo : null) ?? loaded.spec.replyTo ?? process.env.HC_TERMINAL_ID ?? null;
    const cliFiles = (opts.file ?? []).map((file) => resolve7(cwd, file));
    const files = [...loaded.spec.files ?? [], ...cliFiles];
    const paths = resolveBotsPaths(workspaceHomeOpts(opts));
    const home = paths.home;
    const item = createBoardItem({
      home,
      title,
      summary,
      scope,
      replyTo,
      fields: fields2,
      files,
      cwd,
      env: process.env
    });
    const discovery = await discoverWorkspaceBoard(home);
    const boardRunning = Boolean(discovery.running && discovery.info);
    if (boardRunning && discovery.info) {
      await registerBoardWorkspace(discovery.info, home);
    }
    const url = boardRunning && discovery.info ? tokenUrlFor(discovery.info, item.id) : null;
    const guidance = url ? "Send the item URL above directly to the user, then wait for the [BOARD_REPLY] message after they submit the form." : 'The board is not running. Start it with "bots board" (or "bots board --bg"), then send the item URL to the user and wait for [BOARD_REPLY].';
    const payload = {
      id: item.id,
      url,
      boardRunning,
      replyTo: item.replyTo,
      nextStep: guidance,
      guidance,
      home,
      item
    };
    if (opts.json) {
      console.log(JSON.stringify(payload, null, 2));
      return;
    }
    console.log(`Created board item: ${item.id}`);
    console.log(`title: ${item.title}`);
    console.log(`url: ${url ?? "(board not running; start it with: bots board)"}`);
    console.log(`boardRunning: ${boardRunning}`);
    console.log(`replyTo: ${item.replyTo ?? "-"}`);
    console.log(`home: ${home}`);
    console.log(`Next step: ${guidance}`);
  });
}

// src/commands/board.ts
var import_picocolors = __toESM(require_picocolors(), 1);
import { resolve as resolve8 } from "node:path";
function printBoardReport(report, asJson, title) {
  if (asJson) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }
  if (title) console.log(import_picocolors.default.bold(title));
  console.log(`board:      ${report.running ? import_picocolors.default.green("running") : import_picocolors.default.dim("stopped")}`);
  if (report.running) {
    console.log(`url:        ${report.url}`);
    if (report.openUrl) console.log(`open:       ${report.openUrl}`);
    console.log(`pid:        ${report.pid}`);
    console.log(`hcTerminal: ${report.hcTerminal ?? "-"}`);
    console.log(`hostHome:   ${report.hostHome}`);
    console.log(`mode:       ${report.autoShutdown ? "auto" : "persistent"}`);
    console.log(`sessions:   ${report.activeSessions}`);
    console.log(`workspaces: ${report.workspaces.join(", ")}`);
  } else {
    console.log(`home:       ${report.home}`);
  }
  if (report.staleServerFile) console.log(`stale:      ${report.staleServerFile}`);
}
function registerBoardCommand(program2) {
  const board = program2.command("board [action]").description("Run, inspect or stop the single-instance Kanban and ask board (default action: start)").option("--home <dir>", "Explicit workspace directory").option("-g, --global", "Use the personal workspace ~/.herdr-bots/").option("--host <addr>", "Bind address (env/config or 127.0.0.1)").option("--port <number>", "Listen port (env/config or 4317)").option("--bg", "Start managed in background via hc run --bg", false).option("--public-url <baseUrl>", "External base URL used to build direct item links").option("--json", "Output JSON", false).addOption(new Option("--internal-serve", "Internal foreground server used by --bg").hideHelp()).addOption(new Option("--internal-auto", "Internal auto-managed lifecycle used by bots run").hideHelp()).addOption(new Option("--internal-idle-grace-ms <ms>", "Internal auto-shutdown idle grace").hideHelp()).addOption(new Option("--internal-link", "Internal lightweight board-link lease holder").hideHelp()).addOption(new Option("--internal-board-home <dir>", "Internal host workspace home for the board").hideHelp()).addOption(new Option("--internal-session-id <id>", "Internal session lease id").hideHelp()).addOption(new Option("--internal-bot <name>", "Internal bot name for the lease").hideHelp());
  board.action(async (actionRaw, opts) => {
    const action = actionRaw ?? "start";
    if (!["start", "status", "stop"].includes(action)) {
      throw new Error(`Unknown board action "${action}". Use start, status or stop.`);
    }
    const paths = resolveBotsPaths(workspaceHomeOpts(opts));
    const home = paths.home;
    if (opts.internalLink) {
      const sessionId = typeof opts.internalSessionId === "string" && opts.internalSessionId.trim() ? opts.internalSessionId.trim() : `link-${process.pid}`;
      const hostHome = typeof opts.internalBoardHome === "string" && opts.internalBoardHome.trim() ? resolve8(opts.internalBoardHome.trim()) : home;
      const bot = typeof opts.internalBot === "string" && opts.internalBot.trim() ? opts.internalBot.trim() : null;
      const code = await runBoardLinkMode({ home, hostHome, sessionId, bot, env: process.env });
      process.exit(code);
    }
    const cliHost = opts.host === void 0 ? void 0 : readBoardHost(opts.host, "--host");
    const cliPort = opts.port === void 0 ? void 0 : readBoardPort(Number(opts.port), "--port", String(opts.port));
    let cliPublicUrl;
    let publicUrlSpecified = false;
    if (opts.publicUrl !== void 0) {
      publicUrlSpecified = true;
      cliPublicUrl = typeof opts.publicUrl === "string" && opts.publicUrl.trim() === "" ? null : readBoardPublicUrl(opts.publicUrl, "--public-url");
    }
    const settings = resolveBoardSettings({
      home,
      env: process.env,
      host: cliHost,
      port: cliPort,
      publicUrl: cliPublicUrl,
      publicUrlSpecified
    });
    let idleGraceMs;
    if (opts.internalIdleGraceMs !== void 0) {
      idleGraceMs = Number(opts.internalIdleGraceMs);
      if (!Number.isInteger(idleGraceMs) || idleGraceMs < 0) {
        throw new Error(`Invalid --internal-idle-grace-ms "${String(opts.internalIdleGraceMs)}".`);
      }
    }
    if (action === "status") {
      const report2 = await boardStatus({ home, settings, env: process.env });
      printBoardReport(report2, Boolean(opts.json));
      return;
    }
    if (action === "stop") {
      const result2 = await stopBoard({ home, settings, env: process.env });
      if (opts.json) {
        console.log(JSON.stringify(result2, null, 2));
      } else {
        console.log(result2.stopped ? `Stopped board instance${result2.hostHome ? ` (${result2.hostHome})` : ""}.` : "Board is not running.");
        if (result2.removedServerFile) console.log(`Removed stale server file: ${result2.removedServerFile}`);
      }
      return;
    }
    if (opts.bg) {
      const report2 = await startBoardBackground({ home, settings, env: process.env });
      printBoardReport(report2, Boolean(opts.json), report2.reused ? "Board already running (reused)" : "Board started in background");
      return;
    }
    const result = await startBoardForeground({
      home,
      settings,
      env: process.env,
      internalServe: Boolean(opts.internalServe),
      internalAuto: Boolean(opts.internalAuto),
      ...idleGraceMs !== void 0 ? { idleGraceMs } : {}
    });
    if (result.mode === "reuse" && result.report) {
      printBoardReport({ ...result.report, reused: true, registered: Boolean(result.registered) }, Boolean(opts.json), "Board already running (reused)");
      return;
    }
    const info = result.info;
    const report = {
      running: true,
      url: info.url,
      openUrl: `${info.url}/?token=${encodeURIComponent(info.token)}`,
      pid: info.pid,
      hcTerminal: result.hcTerminal ?? null,
      hostHome: info.home,
      home,
      host: info.host,
      port: info.port,
      publicUrl: info.publicUrl,
      workspaces: [info.home],
      source: "foreground",
      autoShutdown: result.autoShutdown ?? Boolean(opts.internalAuto),
      activeSessions: result.activeSessions ?? 0,
      started: true
    };
    printBoardReport(report, Boolean(opts.json), "Board listening");
    const controller = result.controller;
    let closing = false;
    const shutdown = async () => {
      if (closing) return;
      closing = true;
      await controller.stop();
      process.exit(0);
    };
    process.once("SIGINT", () => {
      void shutdown();
    });
    process.once("SIGTERM", () => {
      void shutdown();
    });
    process.once("SIGHUP", () => {
      void shutdown();
    });
  });
}

// src/commands/config.ts
import { randomUUID as randomUUID3 } from "node:crypto";
import { lstatSync as lstatSync2, readFileSync as readFileSync10, renameSync as renameSync2, rmSync as rmSync4, writeFileSync as writeFileSync6 } from "node:fs";

// node_modules/@clack/core/dist/index.mjs
var import_sisteransi = __toESM(require_src(), 1);
import { stdin as j, stdout as M } from "node:process";
var import_picocolors2 = __toESM(require_picocolors(), 1);
import O from "node:readline";
import { Writable as X } from "node:stream";
function DD({ onlyFirst: e2 = false } = {}) {
  const t = ["[\\u001B\\u009B][[\\]()#;?]*(?:(?:(?:(?:;[-a-zA-Z\\d\\/#&.:=?%@~_]+)*|[a-zA-Z\\d]+(?:;[-a-zA-Z\\d\\/#&.:=?%@~_]*)*)?(?:\\u0007|\\u001B\\u005C|\\u009C))", "(?:(?:\\d{1,4}(?:;\\d{0,4})*)?[\\dA-PR-TZcf-nq-uy=><~]))"].join("|");
  return new RegExp(t, e2 ? void 0 : "g");
}
var uD = DD();
function P(e2) {
  if (typeof e2 != "string") throw new TypeError(`Expected a \`string\`, got \`${typeof e2}\``);
  return e2.replace(uD, "");
}
function L(e2) {
  return e2 && e2.__esModule && Object.prototype.hasOwnProperty.call(e2, "default") ? e2.default : e2;
}
var W = { exports: {} };
(function(e2) {
  var u2 = {};
  e2.exports = u2, u2.eastAsianWidth = function(F2) {
    var s = F2.charCodeAt(0), i = F2.length == 2 ? F2.charCodeAt(1) : 0, D2 = s;
    return 55296 <= s && s <= 56319 && 56320 <= i && i <= 57343 && (s &= 1023, i &= 1023, D2 = s << 10 | i, D2 += 65536), D2 == 12288 || 65281 <= D2 && D2 <= 65376 || 65504 <= D2 && D2 <= 65510 ? "F" : D2 == 8361 || 65377 <= D2 && D2 <= 65470 || 65474 <= D2 && D2 <= 65479 || 65482 <= D2 && D2 <= 65487 || 65490 <= D2 && D2 <= 65495 || 65498 <= D2 && D2 <= 65500 || 65512 <= D2 && D2 <= 65518 ? "H" : 4352 <= D2 && D2 <= 4447 || 4515 <= D2 && D2 <= 4519 || 4602 <= D2 && D2 <= 4607 || 9001 <= D2 && D2 <= 9002 || 11904 <= D2 && D2 <= 11929 || 11931 <= D2 && D2 <= 12019 || 12032 <= D2 && D2 <= 12245 || 12272 <= D2 && D2 <= 12283 || 12289 <= D2 && D2 <= 12350 || 12353 <= D2 && D2 <= 12438 || 12441 <= D2 && D2 <= 12543 || 12549 <= D2 && D2 <= 12589 || 12593 <= D2 && D2 <= 12686 || 12688 <= D2 && D2 <= 12730 || 12736 <= D2 && D2 <= 12771 || 12784 <= D2 && D2 <= 12830 || 12832 <= D2 && D2 <= 12871 || 12880 <= D2 && D2 <= 13054 || 13056 <= D2 && D2 <= 19903 || 19968 <= D2 && D2 <= 42124 || 42128 <= D2 && D2 <= 42182 || 43360 <= D2 && D2 <= 43388 || 44032 <= D2 && D2 <= 55203 || 55216 <= D2 && D2 <= 55238 || 55243 <= D2 && D2 <= 55291 || 63744 <= D2 && D2 <= 64255 || 65040 <= D2 && D2 <= 65049 || 65072 <= D2 && D2 <= 65106 || 65108 <= D2 && D2 <= 65126 || 65128 <= D2 && D2 <= 65131 || 110592 <= D2 && D2 <= 110593 || 127488 <= D2 && D2 <= 127490 || 127504 <= D2 && D2 <= 127546 || 127552 <= D2 && D2 <= 127560 || 127568 <= D2 && D2 <= 127569 || 131072 <= D2 && D2 <= 194367 || 177984 <= D2 && D2 <= 196605 || 196608 <= D2 && D2 <= 262141 ? "W" : 32 <= D2 && D2 <= 126 || 162 <= D2 && D2 <= 163 || 165 <= D2 && D2 <= 166 || D2 == 172 || D2 == 175 || 10214 <= D2 && D2 <= 10221 || 10629 <= D2 && D2 <= 10630 ? "Na" : D2 == 161 || D2 == 164 || 167 <= D2 && D2 <= 168 || D2 == 170 || 173 <= D2 && D2 <= 174 || 176 <= D2 && D2 <= 180 || 182 <= D2 && D2 <= 186 || 188 <= D2 && D2 <= 191 || D2 == 198 || D2 == 208 || 215 <= D2 && D2 <= 216 || 222 <= D2 && D2 <= 225 || D2 == 230 || 232 <= D2 && D2 <= 234 || 236 <= D2 && D2 <= 237 || D2 == 240 || 242 <= D2 && D2 <= 243 || 247 <= D2 && D2 <= 250 || D2 == 252 || D2 == 254 || D2 == 257 || D2 == 273 || D2 == 275 || D2 == 283 || 294 <= D2 && D2 <= 295 || D2 == 299 || 305 <= D2 && D2 <= 307 || D2 == 312 || 319 <= D2 && D2 <= 322 || D2 == 324 || 328 <= D2 && D2 <= 331 || D2 == 333 || 338 <= D2 && D2 <= 339 || 358 <= D2 && D2 <= 359 || D2 == 363 || D2 == 462 || D2 == 464 || D2 == 466 || D2 == 468 || D2 == 470 || D2 == 472 || D2 == 474 || D2 == 476 || D2 == 593 || D2 == 609 || D2 == 708 || D2 == 711 || 713 <= D2 && D2 <= 715 || D2 == 717 || D2 == 720 || 728 <= D2 && D2 <= 731 || D2 == 733 || D2 == 735 || 768 <= D2 && D2 <= 879 || 913 <= D2 && D2 <= 929 || 931 <= D2 && D2 <= 937 || 945 <= D2 && D2 <= 961 || 963 <= D2 && D2 <= 969 || D2 == 1025 || 1040 <= D2 && D2 <= 1103 || D2 == 1105 || D2 == 8208 || 8211 <= D2 && D2 <= 8214 || 8216 <= D2 && D2 <= 8217 || 8220 <= D2 && D2 <= 8221 || 8224 <= D2 && D2 <= 8226 || 8228 <= D2 && D2 <= 8231 || D2 == 8240 || 8242 <= D2 && D2 <= 8243 || D2 == 8245 || D2 == 8251 || D2 == 8254 || D2 == 8308 || D2 == 8319 || 8321 <= D2 && D2 <= 8324 || D2 == 8364 || D2 == 8451 || D2 == 8453 || D2 == 8457 || D2 == 8467 || D2 == 8470 || 8481 <= D2 && D2 <= 8482 || D2 == 8486 || D2 == 8491 || 8531 <= D2 && D2 <= 8532 || 8539 <= D2 && D2 <= 8542 || 8544 <= D2 && D2 <= 8555 || 8560 <= D2 && D2 <= 8569 || D2 == 8585 || 8592 <= D2 && D2 <= 8601 || 8632 <= D2 && D2 <= 8633 || D2 == 8658 || D2 == 8660 || D2 == 8679 || D2 == 8704 || 8706 <= D2 && D2 <= 8707 || 8711 <= D2 && D2 <= 8712 || D2 == 8715 || D2 == 8719 || D2 == 8721 || D2 == 8725 || D2 == 8730 || 8733 <= D2 && D2 <= 8736 || D2 == 8739 || D2 == 8741 || 8743 <= D2 && D2 <= 8748 || D2 == 8750 || 8756 <= D2 && D2 <= 8759 || 8764 <= D2 && D2 <= 8765 || D2 == 8776 || D2 == 8780 || D2 == 8786 || 8800 <= D2 && D2 <= 8801 || 8804 <= D2 && D2 <= 8807 || 8810 <= D2 && D2 <= 8811 || 8814 <= D2 && D2 <= 8815 || 8834 <= D2 && D2 <= 8835 || 8838 <= D2 && D2 <= 8839 || D2 == 8853 || D2 == 8857 || D2 == 8869 || D2 == 8895 || D2 == 8978 || 9312 <= D2 && D2 <= 9449 || 9451 <= D2 && D2 <= 9547 || 9552 <= D2 && D2 <= 9587 || 9600 <= D2 && D2 <= 9615 || 9618 <= D2 && D2 <= 9621 || 9632 <= D2 && D2 <= 9633 || 9635 <= D2 && D2 <= 9641 || 9650 <= D2 && D2 <= 9651 || 9654 <= D2 && D2 <= 9655 || 9660 <= D2 && D2 <= 9661 || 9664 <= D2 && D2 <= 9665 || 9670 <= D2 && D2 <= 9672 || D2 == 9675 || 9678 <= D2 && D2 <= 9681 || 9698 <= D2 && D2 <= 9701 || D2 == 9711 || 9733 <= D2 && D2 <= 9734 || D2 == 9737 || 9742 <= D2 && D2 <= 9743 || 9748 <= D2 && D2 <= 9749 || D2 == 9756 || D2 == 9758 || D2 == 9792 || D2 == 9794 || 9824 <= D2 && D2 <= 9825 || 9827 <= D2 && D2 <= 9829 || 9831 <= D2 && D2 <= 9834 || 9836 <= D2 && D2 <= 9837 || D2 == 9839 || 9886 <= D2 && D2 <= 9887 || 9918 <= D2 && D2 <= 9919 || 9924 <= D2 && D2 <= 9933 || 9935 <= D2 && D2 <= 9953 || D2 == 9955 || 9960 <= D2 && D2 <= 9983 || D2 == 10045 || D2 == 10071 || 10102 <= D2 && D2 <= 10111 || 11093 <= D2 && D2 <= 11097 || 12872 <= D2 && D2 <= 12879 || 57344 <= D2 && D2 <= 63743 || 65024 <= D2 && D2 <= 65039 || D2 == 65533 || 127232 <= D2 && D2 <= 127242 || 127248 <= D2 && D2 <= 127277 || 127280 <= D2 && D2 <= 127337 || 127344 <= D2 && D2 <= 127386 || 917760 <= D2 && D2 <= 917999 || 983040 <= D2 && D2 <= 1048573 || 1048576 <= D2 && D2 <= 1114109 ? "A" : "N";
  }, u2.characterLength = function(F2) {
    var s = this.eastAsianWidth(F2);
    return s == "F" || s == "W" || s == "A" ? 2 : 1;
  };
  function t(F2) {
    return F2.match(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[^\uD800-\uDFFF]/g) || [];
  }
  u2.length = function(F2) {
    for (var s = t(F2), i = 0, D2 = 0; D2 < s.length; D2++) i = i + this.characterLength(s[D2]);
    return i;
  }, u2.slice = function(F2, s, i) {
    textLen = u2.length(F2), s = s || 0, i = i || 1, s < 0 && (s = textLen + s), i < 0 && (i = textLen + i);
    for (var D2 = "", C2 = 0, n = t(F2), E = 0; E < n.length; E++) {
      var a = n[E], o2 = u2.length(a);
      if (C2 >= s - (o2 == 2 ? 1 : 0)) if (C2 + o2 <= i) D2 += a;
      else break;
      C2 += o2;
    }
    return D2;
  };
})(W);
var tD = W.exports;
var eD = L(tD);
var FD = function() {
  return /\uD83C\uDFF4\uDB40\uDC67\uDB40\uDC62(?:\uDB40\uDC77\uDB40\uDC6C\uDB40\uDC73|\uDB40\uDC73\uDB40\uDC63\uDB40\uDC74|\uDB40\uDC65\uDB40\uDC6E\uDB40\uDC67)\uDB40\uDC7F|(?:\uD83E\uDDD1\uD83C\uDFFF\u200D\u2764\uFE0F\u200D(?:\uD83D\uDC8B\u200D)?\uD83E\uDDD1|\uD83D\uDC69\uD83C\uDFFF\u200D\uD83E\uDD1D\u200D(?:\uD83D[\uDC68\uDC69]))(?:\uD83C[\uDFFB-\uDFFE])|(?:\uD83E\uDDD1\uD83C\uDFFE\u200D\u2764\uFE0F\u200D(?:\uD83D\uDC8B\u200D)?\uD83E\uDDD1|\uD83D\uDC69\uD83C\uDFFE\u200D\uD83E\uDD1D\u200D(?:\uD83D[\uDC68\uDC69]))(?:\uD83C[\uDFFB-\uDFFD\uDFFF])|(?:\uD83E\uDDD1\uD83C\uDFFD\u200D\u2764\uFE0F\u200D(?:\uD83D\uDC8B\u200D)?\uD83E\uDDD1|\uD83D\uDC69\uD83C\uDFFD\u200D\uD83E\uDD1D\u200D(?:\uD83D[\uDC68\uDC69]))(?:\uD83C[\uDFFB\uDFFC\uDFFE\uDFFF])|(?:\uD83E\uDDD1\uD83C\uDFFC\u200D\u2764\uFE0F\u200D(?:\uD83D\uDC8B\u200D)?\uD83E\uDDD1|\uD83D\uDC69\uD83C\uDFFC\u200D\uD83E\uDD1D\u200D(?:\uD83D[\uDC68\uDC69]))(?:\uD83C[\uDFFB\uDFFD-\uDFFF])|(?:\uD83E\uDDD1\uD83C\uDFFB\u200D\u2764\uFE0F\u200D(?:\uD83D\uDC8B\u200D)?\uD83E\uDDD1|\uD83D\uDC69\uD83C\uDFFB\u200D\uD83E\uDD1D\u200D(?:\uD83D[\uDC68\uDC69]))(?:\uD83C[\uDFFC-\uDFFF])|\uD83D\uDC68(?:\uD83C\uDFFB(?:\u200D(?:\u2764\uFE0F\u200D(?:\uD83D\uDC8B\u200D\uD83D\uDC68(?:\uD83C[\uDFFB-\uDFFF])|\uD83D\uDC68(?:\uD83C[\uDFFB-\uDFFF]))|\uD83E\uDD1D\u200D\uD83D\uDC68(?:\uD83C[\uDFFC-\uDFFF])|[\u2695\u2696\u2708]\uFE0F|\uD83C[\uDF3E\uDF73\uDF7C\uDF93\uDFA4\uDFA8\uDFEB\uDFED]|\uD83D[\uDCBB\uDCBC\uDD27\uDD2C\uDE80\uDE92]|\uD83E[\uDDAF-\uDDB3\uDDBC\uDDBD]))?|(?:\uD83C[\uDFFC-\uDFFF])\u200D\u2764\uFE0F\u200D(?:\uD83D\uDC8B\u200D\uD83D\uDC68(?:\uD83C[\uDFFB-\uDFFF])|\uD83D\uDC68(?:\uD83C[\uDFFB-\uDFFF]))|\u200D(?:\u2764\uFE0F\u200D(?:\uD83D\uDC8B\u200D)?\uD83D\uDC68|(?:\uD83D[\uDC68\uDC69])\u200D(?:\uD83D\uDC66\u200D\uD83D\uDC66|\uD83D\uDC67\u200D(?:\uD83D[\uDC66\uDC67]))|\uD83D\uDC66\u200D\uD83D\uDC66|\uD83D\uDC67\u200D(?:\uD83D[\uDC66\uDC67])|\uD83C[\uDF3E\uDF73\uDF7C\uDF93\uDFA4\uDFA8\uDFEB\uDFED]|\uD83D[\uDCBB\uDCBC\uDD27\uDD2C\uDE80\uDE92]|\uD83E[\uDDAF-\uDDB3\uDDBC\uDDBD])|\uD83C\uDFFF\u200D(?:\uD83E\uDD1D\u200D\uD83D\uDC68(?:\uD83C[\uDFFB-\uDFFE])|\uD83C[\uDF3E\uDF73\uDF7C\uDF93\uDFA4\uDFA8\uDFEB\uDFED]|\uD83D[\uDCBB\uDCBC\uDD27\uDD2C\uDE80\uDE92]|\uD83E[\uDDAF-\uDDB3\uDDBC\uDDBD])|\uD83C\uDFFE\u200D(?:\uD83E\uDD1D\u200D\uD83D\uDC68(?:\uD83C[\uDFFB-\uDFFD\uDFFF])|\uD83C[\uDF3E\uDF73\uDF7C\uDF93\uDFA4\uDFA8\uDFEB\uDFED]|\uD83D[\uDCBB\uDCBC\uDD27\uDD2C\uDE80\uDE92]|\uD83E[\uDDAF-\uDDB3\uDDBC\uDDBD])|\uD83C\uDFFD\u200D(?:\uD83E\uDD1D\u200D\uD83D\uDC68(?:\uD83C[\uDFFB\uDFFC\uDFFE\uDFFF])|\uD83C[\uDF3E\uDF73\uDF7C\uDF93\uDFA4\uDFA8\uDFEB\uDFED]|\uD83D[\uDCBB\uDCBC\uDD27\uDD2C\uDE80\uDE92]|\uD83E[\uDDAF-\uDDB3\uDDBC\uDDBD])|\uD83C\uDFFC\u200D(?:\uD83E\uDD1D\u200D\uD83D\uDC68(?:\uD83C[\uDFFB\uDFFD-\uDFFF])|\uD83C[\uDF3E\uDF73\uDF7C\uDF93\uDFA4\uDFA8\uDFEB\uDFED]|\uD83D[\uDCBB\uDCBC\uDD27\uDD2C\uDE80\uDE92]|\uD83E[\uDDAF-\uDDB3\uDDBC\uDDBD])|(?:\uD83C\uDFFF\u200D[\u2695\u2696\u2708]|\uD83C\uDFFE\u200D[\u2695\u2696\u2708]|\uD83C\uDFFD\u200D[\u2695\u2696\u2708]|\uD83C\uDFFC\u200D[\u2695\u2696\u2708]|\u200D[\u2695\u2696\u2708])\uFE0F|\u200D(?:(?:\uD83D[\uDC68\uDC69])\u200D(?:\uD83D[\uDC66\uDC67])|\uD83D[\uDC66\uDC67])|\uD83C\uDFFF|\uD83C\uDFFE|\uD83C\uDFFD|\uD83C\uDFFC)?|(?:\uD83D\uDC69(?:\uD83C\uDFFB\u200D\u2764\uFE0F\u200D(?:\uD83D\uDC8B\u200D(?:\uD83D[\uDC68\uDC69])|\uD83D[\uDC68\uDC69])|(?:\uD83C[\uDFFC-\uDFFF])\u200D\u2764\uFE0F\u200D(?:\uD83D\uDC8B\u200D(?:\uD83D[\uDC68\uDC69])|\uD83D[\uDC68\uDC69]))|\uD83E\uDDD1(?:\uD83C[\uDFFB-\uDFFF])\u200D\uD83E\uDD1D\u200D\uD83E\uDDD1)(?:\uD83C[\uDFFB-\uDFFF])|\uD83D\uDC69\u200D\uD83D\uDC69\u200D(?:\uD83D\uDC66\u200D\uD83D\uDC66|\uD83D\uDC67\u200D(?:\uD83D[\uDC66\uDC67]))|\uD83D\uDC69(?:\u200D(?:\u2764\uFE0F\u200D(?:\uD83D\uDC8B\u200D(?:\uD83D[\uDC68\uDC69])|\uD83D[\uDC68\uDC69])|\uD83C[\uDF3E\uDF73\uDF7C\uDF93\uDFA4\uDFA8\uDFEB\uDFED]|\uD83D[\uDCBB\uDCBC\uDD27\uDD2C\uDE80\uDE92]|\uD83E[\uDDAF-\uDDB3\uDDBC\uDDBD])|\uD83C\uDFFF\u200D(?:\uD83C[\uDF3E\uDF73\uDF7C\uDF93\uDFA4\uDFA8\uDFEB\uDFED]|\uD83D[\uDCBB\uDCBC\uDD27\uDD2C\uDE80\uDE92]|\uD83E[\uDDAF-\uDDB3\uDDBC\uDDBD])|\uD83C\uDFFE\u200D(?:\uD83C[\uDF3E\uDF73\uDF7C\uDF93\uDFA4\uDFA8\uDFEB\uDFED]|\uD83D[\uDCBB\uDCBC\uDD27\uDD2C\uDE80\uDE92]|\uD83E[\uDDAF-\uDDB3\uDDBC\uDDBD])|\uD83C\uDFFD\u200D(?:\uD83C[\uDF3E\uDF73\uDF7C\uDF93\uDFA4\uDFA8\uDFEB\uDFED]|\uD83D[\uDCBB\uDCBC\uDD27\uDD2C\uDE80\uDE92]|\uD83E[\uDDAF-\uDDB3\uDDBC\uDDBD])|\uD83C\uDFFC\u200D(?:\uD83C[\uDF3E\uDF73\uDF7C\uDF93\uDFA4\uDFA8\uDFEB\uDFED]|\uD83D[\uDCBB\uDCBC\uDD27\uDD2C\uDE80\uDE92]|\uD83E[\uDDAF-\uDDB3\uDDBC\uDDBD])|\uD83C\uDFFB\u200D(?:\uD83C[\uDF3E\uDF73\uDF7C\uDF93\uDFA4\uDFA8\uDFEB\uDFED]|\uD83D[\uDCBB\uDCBC\uDD27\uDD2C\uDE80\uDE92]|\uD83E[\uDDAF-\uDDB3\uDDBC\uDDBD]))|\uD83E\uDDD1(?:\u200D(?:\uD83E\uDD1D\u200D\uD83E\uDDD1|\uD83C[\uDF3E\uDF73\uDF7C\uDF84\uDF93\uDFA4\uDFA8\uDFEB\uDFED]|\uD83D[\uDCBB\uDCBC\uDD27\uDD2C\uDE80\uDE92]|\uD83E[\uDDAF-\uDDB3\uDDBC\uDDBD])|\uD83C\uDFFF\u200D(?:\uD83C[\uDF3E\uDF73\uDF7C\uDF84\uDF93\uDFA4\uDFA8\uDFEB\uDFED]|\uD83D[\uDCBB\uDCBC\uDD27\uDD2C\uDE80\uDE92]|\uD83E[\uDDAF-\uDDB3\uDDBC\uDDBD])|\uD83C\uDFFE\u200D(?:\uD83C[\uDF3E\uDF73\uDF7C\uDF84\uDF93\uDFA4\uDFA8\uDFEB\uDFED]|\uD83D[\uDCBB\uDCBC\uDD27\uDD2C\uDE80\uDE92]|\uD83E[\uDDAF-\uDDB3\uDDBC\uDDBD])|\uD83C\uDFFD\u200D(?:\uD83C[\uDF3E\uDF73\uDF7C\uDF84\uDF93\uDFA4\uDFA8\uDFEB\uDFED]|\uD83D[\uDCBB\uDCBC\uDD27\uDD2C\uDE80\uDE92]|\uD83E[\uDDAF-\uDDB3\uDDBC\uDDBD])|\uD83C\uDFFC\u200D(?:\uD83C[\uDF3E\uDF73\uDF7C\uDF84\uDF93\uDFA4\uDFA8\uDFEB\uDFED]|\uD83D[\uDCBB\uDCBC\uDD27\uDD2C\uDE80\uDE92]|\uD83E[\uDDAF-\uDDB3\uDDBC\uDDBD])|\uD83C\uDFFB\u200D(?:\uD83C[\uDF3E\uDF73\uDF7C\uDF84\uDF93\uDFA4\uDFA8\uDFEB\uDFED]|\uD83D[\uDCBB\uDCBC\uDD27\uDD2C\uDE80\uDE92]|\uD83E[\uDDAF-\uDDB3\uDDBC\uDDBD]))|\uD83D\uDC69\u200D\uD83D\uDC66\u200D\uD83D\uDC66|\uD83D\uDC69\u200D\uD83D\uDC69\u200D(?:\uD83D[\uDC66\uDC67])|\uD83D\uDC69\u200D\uD83D\uDC67\u200D(?:\uD83D[\uDC66\uDC67])|(?:\uD83D\uDC41\uFE0F\u200D\uD83D\uDDE8|\uD83E\uDDD1(?:\uD83C\uDFFF\u200D[\u2695\u2696\u2708]|\uD83C\uDFFE\u200D[\u2695\u2696\u2708]|\uD83C\uDFFD\u200D[\u2695\u2696\u2708]|\uD83C\uDFFC\u200D[\u2695\u2696\u2708]|\uD83C\uDFFB\u200D[\u2695\u2696\u2708]|\u200D[\u2695\u2696\u2708])|\uD83D\uDC69(?:\uD83C\uDFFF\u200D[\u2695\u2696\u2708]|\uD83C\uDFFE\u200D[\u2695\u2696\u2708]|\uD83C\uDFFD\u200D[\u2695\u2696\u2708]|\uD83C\uDFFC\u200D[\u2695\u2696\u2708]|\uD83C\uDFFB\u200D[\u2695\u2696\u2708]|\u200D[\u2695\u2696\u2708])|\uD83D\uDE36\u200D\uD83C\uDF2B|\uD83C\uDFF3\uFE0F\u200D\u26A7|\uD83D\uDC3B\u200D\u2744|(?:(?:\uD83C[\uDFC3\uDFC4\uDFCA]|\uD83D[\uDC6E\uDC70\uDC71\uDC73\uDC77\uDC81\uDC82\uDC86\uDC87\uDE45-\uDE47\uDE4B\uDE4D\uDE4E\uDEA3\uDEB4-\uDEB6]|\uD83E[\uDD26\uDD35\uDD37-\uDD39\uDD3D\uDD3E\uDDB8\uDDB9\uDDCD-\uDDCF\uDDD4\uDDD6-\uDDDD])(?:\uD83C[\uDFFB-\uDFFF])|\uD83D\uDC6F|\uD83E[\uDD3C\uDDDE\uDDDF])\u200D[\u2640\u2642]|(?:\u26F9|\uD83C[\uDFCB\uDFCC]|\uD83D\uDD75)(?:\uFE0F|\uD83C[\uDFFB-\uDFFF])\u200D[\u2640\u2642]|\uD83C\uDFF4\u200D\u2620|(?:\uD83C[\uDFC3\uDFC4\uDFCA]|\uD83D[\uDC6E\uDC70\uDC71\uDC73\uDC77\uDC81\uDC82\uDC86\uDC87\uDE45-\uDE47\uDE4B\uDE4D\uDE4E\uDEA3\uDEB4-\uDEB6]|\uD83E[\uDD26\uDD35\uDD37-\uDD39\uDD3D\uDD3E\uDDB8\uDDB9\uDDCD-\uDDCF\uDDD4\uDDD6-\uDDDD])\u200D[\u2640\u2642]|[\xA9\xAE\u203C\u2049\u2122\u2139\u2194-\u2199\u21A9\u21AA\u2328\u23CF\u23ED-\u23EF\u23F1\u23F2\u23F8-\u23FA\u24C2\u25AA\u25AB\u25B6\u25C0\u25FB\u25FC\u2600-\u2604\u260E\u2611\u2618\u2620\u2622\u2623\u2626\u262A\u262E\u262F\u2638-\u263A\u2640\u2642\u265F\u2660\u2663\u2665\u2666\u2668\u267B\u267E\u2692\u2694-\u2697\u2699\u269B\u269C\u26A0\u26A7\u26B0\u26B1\u26C8\u26CF\u26D1\u26D3\u26E9\u26F0\u26F1\u26F4\u26F7\u26F8\u2702\u2708\u2709\u270F\u2712\u2714\u2716\u271D\u2721\u2733\u2734\u2744\u2747\u2763\u27A1\u2934\u2935\u2B05-\u2B07\u3030\u303D\u3297\u3299]|\uD83C[\uDD70\uDD71\uDD7E\uDD7F\uDE02\uDE37\uDF21\uDF24-\uDF2C\uDF36\uDF7D\uDF96\uDF97\uDF99-\uDF9B\uDF9E\uDF9F\uDFCD\uDFCE\uDFD4-\uDFDF\uDFF5\uDFF7]|\uD83D[\uDC3F\uDCFD\uDD49\uDD4A\uDD6F\uDD70\uDD73\uDD76-\uDD79\uDD87\uDD8A-\uDD8D\uDDA5\uDDA8\uDDB1\uDDB2\uDDBC\uDDC2-\uDDC4\uDDD1-\uDDD3\uDDDC-\uDDDE\uDDE1\uDDE3\uDDE8\uDDEF\uDDF3\uDDFA\uDECB\uDECD-\uDECF\uDEE0-\uDEE5\uDEE9\uDEF0\uDEF3])\uFE0F|\uD83C\uDFF3\uFE0F\u200D\uD83C\uDF08|\uD83D\uDC69\u200D\uD83D\uDC67|\uD83D\uDC69\u200D\uD83D\uDC66|\uD83D\uDE35\u200D\uD83D\uDCAB|\uD83D\uDE2E\u200D\uD83D\uDCA8|\uD83D\uDC15\u200D\uD83E\uDDBA|\uD83E\uDDD1(?:\uD83C\uDFFF|\uD83C\uDFFE|\uD83C\uDFFD|\uD83C\uDFFC|\uD83C\uDFFB)?|\uD83D\uDC69(?:\uD83C\uDFFF|\uD83C\uDFFE|\uD83C\uDFFD|\uD83C\uDFFC|\uD83C\uDFFB)?|\uD83C\uDDFD\uD83C\uDDF0|\uD83C\uDDF6\uD83C\uDDE6|\uD83C\uDDF4\uD83C\uDDF2|\uD83D\uDC08\u200D\u2B1B|\u2764\uFE0F\u200D(?:\uD83D\uDD25|\uD83E\uDE79)|\uD83D\uDC41\uFE0F|\uD83C\uDFF3\uFE0F|\uD83C\uDDFF(?:\uD83C[\uDDE6\uDDF2\uDDFC])|\uD83C\uDDFE(?:\uD83C[\uDDEA\uDDF9])|\uD83C\uDDFC(?:\uD83C[\uDDEB\uDDF8])|\uD83C\uDDFB(?:\uD83C[\uDDE6\uDDE8\uDDEA\uDDEC\uDDEE\uDDF3\uDDFA])|\uD83C\uDDFA(?:\uD83C[\uDDE6\uDDEC\uDDF2\uDDF3\uDDF8\uDDFE\uDDFF])|\uD83C\uDDF9(?:\uD83C[\uDDE6\uDDE8\uDDE9\uDDEB-\uDDED\uDDEF-\uDDF4\uDDF7\uDDF9\uDDFB\uDDFC\uDDFF])|\uD83C\uDDF8(?:\uD83C[\uDDE6-\uDDEA\uDDEC-\uDDF4\uDDF7-\uDDF9\uDDFB\uDDFD-\uDDFF])|\uD83C\uDDF7(?:\uD83C[\uDDEA\uDDF4\uDDF8\uDDFA\uDDFC])|\uD83C\uDDF5(?:\uD83C[\uDDE6\uDDEA-\uDDED\uDDF0-\uDDF3\uDDF7-\uDDF9\uDDFC\uDDFE])|\uD83C\uDDF3(?:\uD83C[\uDDE6\uDDE8\uDDEA-\uDDEC\uDDEE\uDDF1\uDDF4\uDDF5\uDDF7\uDDFA\uDDFF])|\uD83C\uDDF2(?:\uD83C[\uDDE6\uDDE8-\uDDED\uDDF0-\uDDFF])|\uD83C\uDDF1(?:\uD83C[\uDDE6-\uDDE8\uDDEE\uDDF0\uDDF7-\uDDFB\uDDFE])|\uD83C\uDDF0(?:\uD83C[\uDDEA\uDDEC-\uDDEE\uDDF2\uDDF3\uDDF5\uDDF7\uDDFC\uDDFE\uDDFF])|\uD83C\uDDEF(?:\uD83C[\uDDEA\uDDF2\uDDF4\uDDF5])|\uD83C\uDDEE(?:\uD83C[\uDDE8-\uDDEA\uDDF1-\uDDF4\uDDF6-\uDDF9])|\uD83C\uDDED(?:\uD83C[\uDDF0\uDDF2\uDDF3\uDDF7\uDDF9\uDDFA])|\uD83C\uDDEC(?:\uD83C[\uDDE6\uDDE7\uDDE9-\uDDEE\uDDF1-\uDDF3\uDDF5-\uDDFA\uDDFC\uDDFE])|\uD83C\uDDEB(?:\uD83C[\uDDEE-\uDDF0\uDDF2\uDDF4\uDDF7])|\uD83C\uDDEA(?:\uD83C[\uDDE6\uDDE8\uDDEA\uDDEC\uDDED\uDDF7-\uDDFA])|\uD83C\uDDE9(?:\uD83C[\uDDEA\uDDEC\uDDEF\uDDF0\uDDF2\uDDF4\uDDFF])|\uD83C\uDDE8(?:\uD83C[\uDDE6\uDDE8\uDDE9\uDDEB-\uDDEE\uDDF0-\uDDF5\uDDF7\uDDFA-\uDDFF])|\uD83C\uDDE7(?:\uD83C[\uDDE6\uDDE7\uDDE9-\uDDEF\uDDF1-\uDDF4\uDDF6-\uDDF9\uDDFB\uDDFC\uDDFE\uDDFF])|\uD83C\uDDE6(?:\uD83C[\uDDE8-\uDDEC\uDDEE\uDDF1\uDDF2\uDDF4\uDDF6-\uDDFA\uDDFC\uDDFD\uDDFF])|[#\*0-9]\uFE0F\u20E3|\u2764\uFE0F|(?:\uD83C[\uDFC3\uDFC4\uDFCA]|\uD83D[\uDC6E\uDC70\uDC71\uDC73\uDC77\uDC81\uDC82\uDC86\uDC87\uDE45-\uDE47\uDE4B\uDE4D\uDE4E\uDEA3\uDEB4-\uDEB6]|\uD83E[\uDD26\uDD35\uDD37-\uDD39\uDD3D\uDD3E\uDDB8\uDDB9\uDDCD-\uDDCF\uDDD4\uDDD6-\uDDDD])(?:\uD83C[\uDFFB-\uDFFF])|(?:\u26F9|\uD83C[\uDFCB\uDFCC]|\uD83D\uDD75)(?:\uFE0F|\uD83C[\uDFFB-\uDFFF])|\uD83C\uDFF4|(?:[\u270A\u270B]|\uD83C[\uDF85\uDFC2\uDFC7]|\uD83D[\uDC42\uDC43\uDC46-\uDC50\uDC66\uDC67\uDC6B-\uDC6D\uDC72\uDC74-\uDC76\uDC78\uDC7C\uDC83\uDC85\uDC8F\uDC91\uDCAA\uDD7A\uDD95\uDD96\uDE4C\uDE4F\uDEC0\uDECC]|\uD83E[\uDD0C\uDD0F\uDD18-\uDD1C\uDD1E\uDD1F\uDD30-\uDD34\uDD36\uDD77\uDDB5\uDDB6\uDDBB\uDDD2\uDDD3\uDDD5])(?:\uD83C[\uDFFB-\uDFFF])|(?:[\u261D\u270C\u270D]|\uD83D[\uDD74\uDD90])(?:\uFE0F|\uD83C[\uDFFB-\uDFFF])|[\u270A\u270B]|\uD83C[\uDF85\uDFC2\uDFC7]|\uD83D[\uDC08\uDC15\uDC3B\uDC42\uDC43\uDC46-\uDC50\uDC66\uDC67\uDC6B-\uDC6D\uDC72\uDC74-\uDC76\uDC78\uDC7C\uDC83\uDC85\uDC8F\uDC91\uDCAA\uDD7A\uDD95\uDD96\uDE2E\uDE35\uDE36\uDE4C\uDE4F\uDEC0\uDECC]|\uD83E[\uDD0C\uDD0F\uDD18-\uDD1C\uDD1E\uDD1F\uDD30-\uDD34\uDD36\uDD77\uDDB5\uDDB6\uDDBB\uDDD2\uDDD3\uDDD5]|\uD83C[\uDFC3\uDFC4\uDFCA]|\uD83D[\uDC6E\uDC70\uDC71\uDC73\uDC77\uDC81\uDC82\uDC86\uDC87\uDE45-\uDE47\uDE4B\uDE4D\uDE4E\uDEA3\uDEB4-\uDEB6]|\uD83E[\uDD26\uDD35\uDD37-\uDD39\uDD3D\uDD3E\uDDB8\uDDB9\uDDCD-\uDDCF\uDDD4\uDDD6-\uDDDD]|\uD83D\uDC6F|\uD83E[\uDD3C\uDDDE\uDDDF]|[\u231A\u231B\u23E9-\u23EC\u23F0\u23F3\u25FD\u25FE\u2614\u2615\u2648-\u2653\u267F\u2693\u26A1\u26AA\u26AB\u26BD\u26BE\u26C4\u26C5\u26CE\u26D4\u26EA\u26F2\u26F3\u26F5\u26FA\u26FD\u2705\u2728\u274C\u274E\u2753-\u2755\u2757\u2795-\u2797\u27B0\u27BF\u2B1B\u2B1C\u2B50\u2B55]|\uD83C[\uDC04\uDCCF\uDD8E\uDD91-\uDD9A\uDE01\uDE1A\uDE2F\uDE32-\uDE36\uDE38-\uDE3A\uDE50\uDE51\uDF00-\uDF20\uDF2D-\uDF35\uDF37-\uDF7C\uDF7E-\uDF84\uDF86-\uDF93\uDFA0-\uDFC1\uDFC5\uDFC6\uDFC8\uDFC9\uDFCF-\uDFD3\uDFE0-\uDFF0\uDFF8-\uDFFF]|\uD83D[\uDC00-\uDC07\uDC09-\uDC14\uDC16-\uDC3A\uDC3C-\uDC3E\uDC40\uDC44\uDC45\uDC51-\uDC65\uDC6A\uDC79-\uDC7B\uDC7D-\uDC80\uDC84\uDC88-\uDC8E\uDC90\uDC92-\uDCA9\uDCAB-\uDCFC\uDCFF-\uDD3D\uDD4B-\uDD4E\uDD50-\uDD67\uDDA4\uDDFB-\uDE2D\uDE2F-\uDE34\uDE37-\uDE44\uDE48-\uDE4A\uDE80-\uDEA2\uDEA4-\uDEB3\uDEB7-\uDEBF\uDEC1-\uDEC5\uDED0-\uDED2\uDED5-\uDED7\uDEEB\uDEEC\uDEF4-\uDEFC\uDFE0-\uDFEB]|\uD83E[\uDD0D\uDD0E\uDD10-\uDD17\uDD1D\uDD20-\uDD25\uDD27-\uDD2F\uDD3A\uDD3F-\uDD45\uDD47-\uDD76\uDD78\uDD7A-\uDDB4\uDDB7\uDDBA\uDDBC-\uDDCB\uDDD0\uDDE0-\uDDFF\uDE70-\uDE74\uDE78-\uDE7A\uDE80-\uDE86\uDE90-\uDEA8\uDEB0-\uDEB6\uDEC0-\uDEC2\uDED0-\uDED6]|(?:[\u231A\u231B\u23E9-\u23EC\u23F0\u23F3\u25FD\u25FE\u2614\u2615\u2648-\u2653\u267F\u2693\u26A1\u26AA\u26AB\u26BD\u26BE\u26C4\u26C5\u26CE\u26D4\u26EA\u26F2\u26F3\u26F5\u26FA\u26FD\u2705\u270A\u270B\u2728\u274C\u274E\u2753-\u2755\u2757\u2795-\u2797\u27B0\u27BF\u2B1B\u2B1C\u2B50\u2B55]|\uD83C[\uDC04\uDCCF\uDD8E\uDD91-\uDD9A\uDDE6-\uDDFF\uDE01\uDE1A\uDE2F\uDE32-\uDE36\uDE38-\uDE3A\uDE50\uDE51\uDF00-\uDF20\uDF2D-\uDF35\uDF37-\uDF7C\uDF7E-\uDF93\uDFA0-\uDFCA\uDFCF-\uDFD3\uDFE0-\uDFF0\uDFF4\uDFF8-\uDFFF]|\uD83D[\uDC00-\uDC3E\uDC40\uDC42-\uDCFC\uDCFF-\uDD3D\uDD4B-\uDD4E\uDD50-\uDD67\uDD7A\uDD95\uDD96\uDDA4\uDDFB-\uDE4F\uDE80-\uDEC5\uDECC\uDED0-\uDED2\uDED5-\uDED7\uDEEB\uDEEC\uDEF4-\uDEFC\uDFE0-\uDFEB]|\uD83E[\uDD0C-\uDD3A\uDD3C-\uDD45\uDD47-\uDD78\uDD7A-\uDDCB\uDDCD-\uDDFF\uDE70-\uDE74\uDE78-\uDE7A\uDE80-\uDE86\uDE90-\uDEA8\uDEB0-\uDEB6\uDEC0-\uDEC2\uDED0-\uDED6])|(?:[#\*0-9\xA9\xAE\u203C\u2049\u2122\u2139\u2194-\u2199\u21A9\u21AA\u231A\u231B\u2328\u23CF\u23E9-\u23F3\u23F8-\u23FA\u24C2\u25AA\u25AB\u25B6\u25C0\u25FB-\u25FE\u2600-\u2604\u260E\u2611\u2614\u2615\u2618\u261D\u2620\u2622\u2623\u2626\u262A\u262E\u262F\u2638-\u263A\u2640\u2642\u2648-\u2653\u265F\u2660\u2663\u2665\u2666\u2668\u267B\u267E\u267F\u2692-\u2697\u2699\u269B\u269C\u26A0\u26A1\u26A7\u26AA\u26AB\u26B0\u26B1\u26BD\u26BE\u26C4\u26C5\u26C8\u26CE\u26CF\u26D1\u26D3\u26D4\u26E9\u26EA\u26F0-\u26F5\u26F7-\u26FA\u26FD\u2702\u2705\u2708-\u270D\u270F\u2712\u2714\u2716\u271D\u2721\u2728\u2733\u2734\u2744\u2747\u274C\u274E\u2753-\u2755\u2757\u2763\u2764\u2795-\u2797\u27A1\u27B0\u27BF\u2934\u2935\u2B05-\u2B07\u2B1B\u2B1C\u2B50\u2B55\u3030\u303D\u3297\u3299]|\uD83C[\uDC04\uDCCF\uDD70\uDD71\uDD7E\uDD7F\uDD8E\uDD91-\uDD9A\uDDE6-\uDDFF\uDE01\uDE02\uDE1A\uDE2F\uDE32-\uDE3A\uDE50\uDE51\uDF00-\uDF21\uDF24-\uDF93\uDF96\uDF97\uDF99-\uDF9B\uDF9E-\uDFF0\uDFF3-\uDFF5\uDFF7-\uDFFF]|\uD83D[\uDC00-\uDCFD\uDCFF-\uDD3D\uDD49-\uDD4E\uDD50-\uDD67\uDD6F\uDD70\uDD73-\uDD7A\uDD87\uDD8A-\uDD8D\uDD90\uDD95\uDD96\uDDA4\uDDA5\uDDA8\uDDB1\uDDB2\uDDBC\uDDC2-\uDDC4\uDDD1-\uDDD3\uDDDC-\uDDDE\uDDE1\uDDE3\uDDE8\uDDEF\uDDF3\uDDFA-\uDE4F\uDE80-\uDEC5\uDECB-\uDED2\uDED5-\uDED7\uDEE0-\uDEE5\uDEE9\uDEEB\uDEEC\uDEF0\uDEF3-\uDEFC\uDFE0-\uDFEB]|\uD83E[\uDD0C-\uDD3A\uDD3C-\uDD45\uDD47-\uDD78\uDD7A-\uDDCB\uDDCD-\uDDFF\uDE70-\uDE74\uDE78-\uDE7A\uDE80-\uDE86\uDE90-\uDEA8\uDEB0-\uDEB6\uDEC0-\uDEC2\uDED0-\uDED6])\uFE0F|(?:[\u261D\u26F9\u270A-\u270D]|\uD83C[\uDF85\uDFC2-\uDFC4\uDFC7\uDFCA-\uDFCC]|\uD83D[\uDC42\uDC43\uDC46-\uDC50\uDC66-\uDC78\uDC7C\uDC81-\uDC83\uDC85-\uDC87\uDC8F\uDC91\uDCAA\uDD74\uDD75\uDD7A\uDD90\uDD95\uDD96\uDE45-\uDE47\uDE4B-\uDE4F\uDEA3\uDEB4-\uDEB6\uDEC0\uDECC]|\uD83E[\uDD0C\uDD0F\uDD18-\uDD1F\uDD26\uDD30-\uDD39\uDD3C-\uDD3E\uDD77\uDDB5\uDDB6\uDDB8\uDDB9\uDDBB\uDDCD-\uDDCF\uDDD1-\uDDDD])/g;
};
var sD = L(FD);
function p(e2, u2 = {}) {
  if (typeof e2 != "string" || e2.length === 0 || (u2 = { ambiguousIsNarrow: true, ...u2 }, e2 = P(e2), e2.length === 0)) return 0;
  e2 = e2.replace(sD(), "  ");
  const t = u2.ambiguousIsNarrow ? 1 : 2;
  let F2 = 0;
  for (const s of e2) {
    const i = s.codePointAt(0);
    if (i <= 31 || i >= 127 && i <= 159 || i >= 768 && i <= 879) continue;
    switch (eD.eastAsianWidth(s)) {
      case "F":
      case "W":
        F2 += 2;
        break;
      case "A":
        F2 += t;
        break;
      default:
        F2 += 1;
    }
  }
  return F2;
}
var w = 10;
var N = (e2 = 0) => (u2) => `\x1B[${u2 + e2}m`;
var I = (e2 = 0) => (u2) => `\x1B[${38 + e2};5;${u2}m`;
var R = (e2 = 0) => (u2, t, F2) => `\x1B[${38 + e2};2;${u2};${t};${F2}m`;
var r = { modifier: { reset: [0, 0], bold: [1, 22], dim: [2, 22], italic: [3, 23], underline: [4, 24], overline: [53, 55], inverse: [7, 27], hidden: [8, 28], strikethrough: [9, 29] }, color: { black: [30, 39], red: [31, 39], green: [32, 39], yellow: [33, 39], blue: [34, 39], magenta: [35, 39], cyan: [36, 39], white: [37, 39], blackBright: [90, 39], gray: [90, 39], grey: [90, 39], redBright: [91, 39], greenBright: [92, 39], yellowBright: [93, 39], blueBright: [94, 39], magentaBright: [95, 39], cyanBright: [96, 39], whiteBright: [97, 39] }, bgColor: { bgBlack: [40, 49], bgRed: [41, 49], bgGreen: [42, 49], bgYellow: [43, 49], bgBlue: [44, 49], bgMagenta: [45, 49], bgCyan: [46, 49], bgWhite: [47, 49], bgBlackBright: [100, 49], bgGray: [100, 49], bgGrey: [100, 49], bgRedBright: [101, 49], bgGreenBright: [102, 49], bgYellowBright: [103, 49], bgBlueBright: [104, 49], bgMagentaBright: [105, 49], bgCyanBright: [106, 49], bgWhiteBright: [107, 49] } };
Object.keys(r.modifier);
var iD = Object.keys(r.color);
var CD = Object.keys(r.bgColor);
[...iD, ...CD];
function rD() {
  const e2 = /* @__PURE__ */ new Map();
  for (const [u2, t] of Object.entries(r)) {
    for (const [F2, s] of Object.entries(t)) r[F2] = { open: `\x1B[${s[0]}m`, close: `\x1B[${s[1]}m` }, t[F2] = r[F2], e2.set(s[0], s[1]);
    Object.defineProperty(r, u2, { value: t, enumerable: false });
  }
  return Object.defineProperty(r, "codes", { value: e2, enumerable: false }), r.color.close = "\x1B[39m", r.bgColor.close = "\x1B[49m", r.color.ansi = N(), r.color.ansi256 = I(), r.color.ansi16m = R(), r.bgColor.ansi = N(w), r.bgColor.ansi256 = I(w), r.bgColor.ansi16m = R(w), Object.defineProperties(r, { rgbToAnsi256: { value: (u2, t, F2) => u2 === t && t === F2 ? u2 < 8 ? 16 : u2 > 248 ? 231 : Math.round((u2 - 8) / 247 * 24) + 232 : 16 + 36 * Math.round(u2 / 255 * 5) + 6 * Math.round(t / 255 * 5) + Math.round(F2 / 255 * 5), enumerable: false }, hexToRgb: { value: (u2) => {
    const t = /[a-f\d]{6}|[a-f\d]{3}/i.exec(u2.toString(16));
    if (!t) return [0, 0, 0];
    let [F2] = t;
    F2.length === 3 && (F2 = [...F2].map((i) => i + i).join(""));
    const s = Number.parseInt(F2, 16);
    return [s >> 16 & 255, s >> 8 & 255, s & 255];
  }, enumerable: false }, hexToAnsi256: { value: (u2) => r.rgbToAnsi256(...r.hexToRgb(u2)), enumerable: false }, ansi256ToAnsi: { value: (u2) => {
    if (u2 < 8) return 30 + u2;
    if (u2 < 16) return 90 + (u2 - 8);
    let t, F2, s;
    if (u2 >= 232) t = ((u2 - 232) * 10 + 8) / 255, F2 = t, s = t;
    else {
      u2 -= 16;
      const C2 = u2 % 36;
      t = Math.floor(u2 / 36) / 5, F2 = Math.floor(C2 / 6) / 5, s = C2 % 6 / 5;
    }
    const i = Math.max(t, F2, s) * 2;
    if (i === 0) return 30;
    let D2 = 30 + (Math.round(s) << 2 | Math.round(F2) << 1 | Math.round(t));
    return i === 2 && (D2 += 60), D2;
  }, enumerable: false }, rgbToAnsi: { value: (u2, t, F2) => r.ansi256ToAnsi(r.rgbToAnsi256(u2, t, F2)), enumerable: false }, hexToAnsi: { value: (u2) => r.ansi256ToAnsi(r.hexToAnsi256(u2)), enumerable: false } }), r;
}
var ED = rD();
var d = /* @__PURE__ */ new Set(["\x1B", "\x9B"]);
var oD = 39;
var y = "\x07";
var V = "[";
var nD = "]";
var G = "m";
var _ = `${nD}8;;`;
var z = (e2) => `${d.values().next().value}${V}${e2}${G}`;
var K = (e2) => `${d.values().next().value}${_}${e2}${y}`;
var aD = (e2) => e2.split(" ").map((u2) => p(u2));
var k = (e2, u2, t) => {
  const F2 = [...u2];
  let s = false, i = false, D2 = p(P(e2[e2.length - 1]));
  for (const [C2, n] of F2.entries()) {
    const E = p(n);
    if (D2 + E <= t ? e2[e2.length - 1] += n : (e2.push(n), D2 = 0), d.has(n) && (s = true, i = F2.slice(C2 + 1).join("").startsWith(_)), s) {
      i ? n === y && (s = false, i = false) : n === G && (s = false);
      continue;
    }
    D2 += E, D2 === t && C2 < F2.length - 1 && (e2.push(""), D2 = 0);
  }
  !D2 && e2[e2.length - 1].length > 0 && e2.length > 1 && (e2[e2.length - 2] += e2.pop());
};
var hD = (e2) => {
  const u2 = e2.split(" ");
  let t = u2.length;
  for (; t > 0 && !(p(u2[t - 1]) > 0); ) t--;
  return t === u2.length ? e2 : u2.slice(0, t).join(" ") + u2.slice(t).join("");
};
var lD = (e2, u2, t = {}) => {
  if (t.trim !== false && e2.trim() === "") return "";
  let F2 = "", s, i;
  const D2 = aD(e2);
  let C2 = [""];
  for (const [E, a] of e2.split(" ").entries()) {
    t.trim !== false && (C2[C2.length - 1] = C2[C2.length - 1].trimStart());
    let o2 = p(C2[C2.length - 1]);
    if (E !== 0 && (o2 >= u2 && (t.wordWrap === false || t.trim === false) && (C2.push(""), o2 = 0), (o2 > 0 || t.trim === false) && (C2[C2.length - 1] += " ", o2++)), t.hard && D2[E] > u2) {
      const c = u2 - o2, f = 1 + Math.floor((D2[E] - c - 1) / u2);
      Math.floor((D2[E] - 1) / u2) < f && C2.push(""), k(C2, a, u2);
      continue;
    }
    if (o2 + D2[E] > u2 && o2 > 0 && D2[E] > 0) {
      if (t.wordWrap === false && o2 < u2) {
        k(C2, a, u2);
        continue;
      }
      C2.push("");
    }
    if (o2 + D2[E] > u2 && t.wordWrap === false) {
      k(C2, a, u2);
      continue;
    }
    C2[C2.length - 1] += a;
  }
  t.trim !== false && (C2 = C2.map((E) => hD(E)));
  const n = [...C2.join(`
`)];
  for (const [E, a] of n.entries()) {
    if (F2 += a, d.has(a)) {
      const { groups: c } = new RegExp(`(?:\\${V}(?<code>\\d+)m|\\${_}(?<uri>.*)${y})`).exec(n.slice(E).join("")) || { groups: {} };
      if (c.code !== void 0) {
        const f = Number.parseFloat(c.code);
        s = f === oD ? void 0 : f;
      } else c.uri !== void 0 && (i = c.uri.length === 0 ? void 0 : c.uri);
    }
    const o2 = ED.codes.get(Number(s));
    n[E + 1] === `
` ? (i && (F2 += K("")), s && o2 && (F2 += z(o2))) : a === `
` && (s && o2 && (F2 += z(s)), i && (F2 += K(i)));
  }
  return F2;
};
function Y(e2, u2, t) {
  return String(e2).normalize().replace(/\r\n/g, `
`).split(`
`).map((F2) => lD(F2, u2, t)).join(`
`);
}
var xD = ["up", "down", "left", "right", "space", "enter", "cancel"];
var B = { actions: new Set(xD), aliases: /* @__PURE__ */ new Map([["k", "up"], ["j", "down"], ["h", "left"], ["l", "right"], ["", "cancel"], ["escape", "cancel"]]) };
function $(e2, u2) {
  if (typeof e2 == "string") return B.aliases.get(e2) === u2;
  for (const t of e2) if (t !== void 0 && $(t, u2)) return true;
  return false;
}
function BD(e2, u2) {
  if (e2 === u2) return;
  const t = e2.split(`
`), F2 = u2.split(`
`), s = [];
  for (let i = 0; i < Math.max(t.length, F2.length); i++) t[i] !== F2[i] && s.push(i);
  return s;
}
var AD = globalThis.process.platform.startsWith("win");
var S = /* @__PURE__ */ Symbol("clack:cancel");
function pD(e2) {
  return e2 === S;
}
function m(e2, u2) {
  const t = e2;
  t.isTTY && t.setRawMode(u2);
}
var gD = Object.defineProperty;
var vD = (e2, u2, t) => u2 in e2 ? gD(e2, u2, { enumerable: true, configurable: true, writable: true, value: t }) : e2[u2] = t;
var h = (e2, u2, t) => (vD(e2, typeof u2 != "symbol" ? u2 + "" : u2, t), t);
var x = class {
  constructor(u2, t = true) {
    h(this, "input"), h(this, "output"), h(this, "_abortSignal"), h(this, "rl"), h(this, "opts"), h(this, "_render"), h(this, "_track", false), h(this, "_prevFrame", ""), h(this, "_subscribers", /* @__PURE__ */ new Map()), h(this, "_cursor", 0), h(this, "state", "initial"), h(this, "error", ""), h(this, "value");
    const { input: F2 = j, output: s = M, render: i, signal: D2, ...C2 } = u2;
    this.opts = C2, this.onKeypress = this.onKeypress.bind(this), this.close = this.close.bind(this), this.render = this.render.bind(this), this._render = i.bind(this), this._track = t, this._abortSignal = D2, this.input = F2, this.output = s;
  }
  unsubscribe() {
    this._subscribers.clear();
  }
  setSubscriber(u2, t) {
    const F2 = this._subscribers.get(u2) ?? [];
    F2.push(t), this._subscribers.set(u2, F2);
  }
  on(u2, t) {
    this.setSubscriber(u2, { cb: t });
  }
  once(u2, t) {
    this.setSubscriber(u2, { cb: t, once: true });
  }
  emit(u2, ...t) {
    const F2 = this._subscribers.get(u2) ?? [], s = [];
    for (const i of F2) i.cb(...t), i.once && s.push(() => F2.splice(F2.indexOf(i), 1));
    for (const i of s) i();
  }
  prompt() {
    return new Promise((u2, t) => {
      if (this._abortSignal) {
        if (this._abortSignal.aborted) return this.state = "cancel", this.close(), u2(S);
        this._abortSignal.addEventListener("abort", () => {
          this.state = "cancel", this.close();
        }, { once: true });
      }
      const F2 = new X();
      F2._write = (s, i, D2) => {
        this._track && (this.value = this.rl?.line.replace(/\t/g, ""), this._cursor = this.rl?.cursor ?? 0, this.emit("value", this.value)), D2();
      }, this.input.pipe(F2), this.rl = O.createInterface({ input: this.input, output: F2, tabSize: 2, prompt: "", escapeCodeTimeout: 50, terminal: true }), O.emitKeypressEvents(this.input, this.rl), this.rl.prompt(), this.opts.initialValue !== void 0 && this._track && this.rl.write(this.opts.initialValue), this.input.on("keypress", this.onKeypress), m(this.input, true), this.output.on("resize", this.render), this.render(), this.once("submit", () => {
        this.output.write(import_sisteransi.cursor.show), this.output.off("resize", this.render), m(this.input, false), u2(this.value);
      }), this.once("cancel", () => {
        this.output.write(import_sisteransi.cursor.show), this.output.off("resize", this.render), m(this.input, false), u2(S);
      });
    });
  }
  onKeypress(u2, t) {
    if (this.state === "error" && (this.state = "active"), t?.name && (!this._track && B.aliases.has(t.name) && this.emit("cursor", B.aliases.get(t.name)), B.actions.has(t.name) && this.emit("cursor", t.name)), u2 && (u2.toLowerCase() === "y" || u2.toLowerCase() === "n") && this.emit("confirm", u2.toLowerCase() === "y"), u2 === "	" && this.opts.placeholder && (this.value || (this.rl?.write(this.opts.placeholder), this.emit("value", this.opts.placeholder))), u2 && this.emit("key", u2.toLowerCase()), t?.name === "return") {
      if (this.opts.validate) {
        const F2 = this.opts.validate(this.value);
        F2 && (this.error = F2 instanceof Error ? F2.message : F2, this.state = "error", this.rl?.write(this.value));
      }
      this.state !== "error" && (this.state = "submit");
    }
    $([u2, t?.name, t?.sequence], "cancel") && (this.state = "cancel"), (this.state === "submit" || this.state === "cancel") && this.emit("finalize"), this.render(), (this.state === "submit" || this.state === "cancel") && this.close();
  }
  close() {
    this.input.unpipe(), this.input.removeListener("keypress", this.onKeypress), this.output.write(`
`), m(this.input, false), this.rl?.close(), this.rl = void 0, this.emit(`${this.state}`, this.value), this.unsubscribe();
  }
  restoreCursor() {
    const u2 = Y(this._prevFrame, process.stdout.columns, { hard: true }).split(`
`).length - 1;
    this.output.write(import_sisteransi.cursor.move(-999, u2 * -1));
  }
  render() {
    const u2 = Y(this._render(this) ?? "", process.stdout.columns, { hard: true });
    if (u2 !== this._prevFrame) {
      if (this.state === "initial") this.output.write(import_sisteransi.cursor.hide);
      else {
        const t = BD(this._prevFrame, u2);
        if (this.restoreCursor(), t && t?.length === 1) {
          const F2 = t[0];
          this.output.write(import_sisteransi.cursor.move(0, F2)), this.output.write(import_sisteransi.erase.lines(1));
          const s = u2.split(`
`);
          this.output.write(s[F2]), this._prevFrame = u2, this.output.write(import_sisteransi.cursor.move(0, s.length - F2 - 1));
          return;
        }
        if (t && t?.length > 1) {
          const F2 = t[0];
          this.output.write(import_sisteransi.cursor.move(0, F2)), this.output.write(import_sisteransi.erase.down());
          const s = u2.split(`
`).slice(F2);
          this.output.write(s.join(`
`)), this._prevFrame = u2;
          return;
        }
        this.output.write(import_sisteransi.erase.down());
      }
      this.output.write(u2), this.state === "initial" && (this.state = "active"), this._prevFrame = u2;
    }
  }
};
var dD = class extends x {
  get cursor() {
    return this.value ? 0 : 1;
  }
  get _value() {
    return this.cursor === 0;
  }
  constructor(u2) {
    super(u2, false), this.value = !!u2.initialValue, this.on("value", () => {
      this.value = this._value;
    }), this.on("confirm", (t) => {
      this.output.write(import_sisteransi.cursor.move(0, -1)), this.value = t, this.state = "submit", this.close();
    }), this.on("cursor", () => {
      this.value = !this.value;
    });
  }
};
var A;
A = /* @__PURE__ */ new WeakMap();
var TD = Object.defineProperty;
var jD = (e2, u2, t) => u2 in e2 ? TD(e2, u2, { enumerable: true, configurable: true, writable: true, value: t }) : e2[u2] = t;
var U = (e2, u2, t) => (jD(e2, typeof u2 != "symbol" ? u2 + "" : u2, t), t);
var MD = class extends x {
  constructor({ mask: u2, ...t }) {
    super(t), U(this, "valueWithCursor", ""), U(this, "_mask", "\u2022"), this._mask = u2 ?? "\u2022", this.on("finalize", () => {
      this.valueWithCursor = this.masked;
    }), this.on("value", () => {
      if (this.cursor >= this.value.length) this.valueWithCursor = `${this.masked}${import_picocolors2.default.inverse(import_picocolors2.default.hidden("_"))}`;
      else {
        const F2 = this.masked.slice(0, this.cursor), s = this.masked.slice(this.cursor);
        this.valueWithCursor = `${F2}${import_picocolors2.default.inverse(s[0])}${s.slice(1)}`;
      }
    });
  }
  get cursor() {
    return this._cursor;
  }
  get masked() {
    return this.value.replaceAll(/./g, this._mask);
  }
};
var OD = Object.defineProperty;
var PD = (e2, u2, t) => u2 in e2 ? OD(e2, u2, { enumerable: true, configurable: true, writable: true, value: t }) : e2[u2] = t;
var J = (e2, u2, t) => (PD(e2, typeof u2 != "symbol" ? u2 + "" : u2, t), t);
var LD = class extends x {
  constructor(u2) {
    super(u2, false), J(this, "options"), J(this, "cursor", 0), this.options = u2.options, this.cursor = this.options.findIndex(({ value: t }) => t === u2.initialValue), this.cursor === -1 && (this.cursor = 0), this.changeValue(), this.on("cursor", (t) => {
      switch (t) {
        case "left":
        case "up":
          this.cursor = this.cursor === 0 ? this.options.length - 1 : this.cursor - 1;
          break;
        case "down":
        case "right":
          this.cursor = this.cursor === this.options.length - 1 ? 0 : this.cursor + 1;
          break;
      }
      this.changeValue();
    });
  }
  get _value() {
    return this.options[this.cursor];
  }
  changeValue() {
    this.value = this._value.value;
  }
};
var RD = class extends x {
  get valueWithCursor() {
    if (this.state === "submit") return this.value;
    if (this.cursor >= this.value.length) return `${this.value}\u2588`;
    const u2 = this.value.slice(0, this.cursor), [t, ...F2] = this.value.slice(this.cursor);
    return `${u2}${import_picocolors2.default.inverse(t)}${F2.join("")}`;
  }
  get cursor() {
    return this._cursor;
  }
  constructor(u2) {
    super(u2), this.on("finalize", () => {
      this.value || (this.value = u2.defaultValue);
    });
  }
};

// node_modules/@clack/prompts/dist/index.mjs
var import_picocolors3 = __toESM(require_picocolors(), 1);
var import_sisteransi2 = __toESM(require_src(), 1);
import y2 from "node:process";
function ce() {
  return y2.platform !== "win32" ? y2.env.TERM !== "linux" : !!y2.env.CI || !!y2.env.WT_SESSION || !!y2.env.TERMINUS_SUBLIME || y2.env.ConEmuTask === "{cmd::Cmder}" || y2.env.TERM_PROGRAM === "Terminus-Sublime" || y2.env.TERM_PROGRAM === "vscode" || y2.env.TERM === "xterm-256color" || y2.env.TERM === "alacritty" || y2.env.TERMINAL_EMULATOR === "JetBrains-JediTerm";
}
var V2 = ce();
var u = (t, n) => V2 ? t : n;
var le = u("\u25C6", "*");
var L2 = u("\u25A0", "x");
var W2 = u("\u25B2", "x");
var C = u("\u25C7", "o");
var ue = u("\u250C", "T");
var o = u("\u2502", "|");
var d2 = u("\u2514", "\u2014");
var k2 = u("\u25CF", ">");
var P2 = u("\u25CB", " ");
var A2 = u("\u25FB", "[\u2022]");
var T = u("\u25FC", "[+]");
var F = u("\u25FB", "[ ]");
var $e = u("\u25AA", "\u2022");
var _2 = u("\u2500", "-");
var me = u("\u256E", "+");
var de = u("\u251C", "+");
var pe = u("\u256F", "+");
var q = u("\u25CF", "\u2022");
var D = u("\u25C6", "*");
var U2 = u("\u25B2", "!");
var K2 = u("\u25A0", "x");
var b2 = (t) => {
  switch (t) {
    case "initial":
    case "active":
      return import_picocolors3.default.cyan(le);
    case "cancel":
      return import_picocolors3.default.red(L2);
    case "error":
      return import_picocolors3.default.yellow(W2);
    case "submit":
      return import_picocolors3.default.green(C);
  }
};
var G2 = (t) => {
  const { cursor: n, options: r2, style: i } = t, s = t.maxItems ?? Number.POSITIVE_INFINITY, c = Math.max(process.stdout.rows - 4, 0), a = Math.min(c, Math.max(s, 5));
  let l2 = 0;
  n >= l2 + a - 3 ? l2 = Math.max(Math.min(n - a + 3, r2.length - a), 0) : n < l2 + 2 && (l2 = Math.max(n - 2, 0));
  const $2 = a < r2.length && l2 > 0, g = a < r2.length && l2 + a < r2.length;
  return r2.slice(l2, l2 + a).map((p2, v2, f) => {
    const j2 = v2 === 0 && $2, E = v2 === f.length - 1 && g;
    return j2 || E ? import_picocolors3.default.dim("...") : i(p2, v2 + l2 === n);
  });
};
var he = (t) => new RD({ validate: t.validate, placeholder: t.placeholder, defaultValue: t.defaultValue, initialValue: t.initialValue, render() {
  const n = `${import_picocolors3.default.gray(o)}
${b2(this.state)}  ${t.message}
`, r2 = t.placeholder ? import_picocolors3.default.inverse(t.placeholder[0]) + import_picocolors3.default.dim(t.placeholder.slice(1)) : import_picocolors3.default.inverse(import_picocolors3.default.hidden("_")), i = this.value ? this.valueWithCursor : r2;
  switch (this.state) {
    case "error":
      return `${n.trim()}
${import_picocolors3.default.yellow(o)}  ${i}
${import_picocolors3.default.yellow(d2)}  ${import_picocolors3.default.yellow(this.error)}
`;
    case "submit":
      return `${n}${import_picocolors3.default.gray(o)}  ${import_picocolors3.default.dim(this.value || t.placeholder)}`;
    case "cancel":
      return `${n}${import_picocolors3.default.gray(o)}  ${import_picocolors3.default.strikethrough(import_picocolors3.default.dim(this.value ?? ""))}${this.value?.trim() ? `
${import_picocolors3.default.gray(o)}` : ""}`;
    default:
      return `${n}${import_picocolors3.default.cyan(o)}  ${i}
${import_picocolors3.default.cyan(d2)}
`;
  }
} }).prompt();
var ge = (t) => new MD({ validate: t.validate, mask: t.mask ?? $e, render() {
  const n = `${import_picocolors3.default.gray(o)}
${b2(this.state)}  ${t.message}
`, r2 = this.valueWithCursor, i = this.masked;
  switch (this.state) {
    case "error":
      return `${n.trim()}
${import_picocolors3.default.yellow(o)}  ${i}
${import_picocolors3.default.yellow(d2)}  ${import_picocolors3.default.yellow(this.error)}
`;
    case "submit":
      return `${n}${import_picocolors3.default.gray(o)}  ${import_picocolors3.default.dim(i)}`;
    case "cancel":
      return `${n}${import_picocolors3.default.gray(o)}  ${import_picocolors3.default.strikethrough(import_picocolors3.default.dim(i ?? ""))}${i ? `
${import_picocolors3.default.gray(o)}` : ""}`;
    default:
      return `${n}${import_picocolors3.default.cyan(o)}  ${r2}
${import_picocolors3.default.cyan(d2)}
`;
  }
} }).prompt();
var ye = (t) => {
  const n = t.active ?? "Yes", r2 = t.inactive ?? "No";
  return new dD({ active: n, inactive: r2, initialValue: t.initialValue ?? true, render() {
    const i = `${import_picocolors3.default.gray(o)}
${b2(this.state)}  ${t.message}
`, s = this.value ? n : r2;
    switch (this.state) {
      case "submit":
        return `${i}${import_picocolors3.default.gray(o)}  ${import_picocolors3.default.dim(s)}`;
      case "cancel":
        return `${i}${import_picocolors3.default.gray(o)}  ${import_picocolors3.default.strikethrough(import_picocolors3.default.dim(s))}
${import_picocolors3.default.gray(o)}`;
      default:
        return `${i}${import_picocolors3.default.cyan(o)}  ${this.value ? `${import_picocolors3.default.green(k2)} ${n}` : `${import_picocolors3.default.dim(P2)} ${import_picocolors3.default.dim(n)}`} ${import_picocolors3.default.dim("/")} ${this.value ? `${import_picocolors3.default.dim(P2)} ${import_picocolors3.default.dim(r2)}` : `${import_picocolors3.default.green(k2)} ${r2}`}
${import_picocolors3.default.cyan(d2)}
`;
    }
  } }).prompt();
};
var ve = (t) => {
  const n = (r2, i) => {
    const s = r2.label ?? String(r2.value);
    switch (i) {
      case "selected":
        return `${import_picocolors3.default.dim(s)}`;
      case "active":
        return `${import_picocolors3.default.green(k2)} ${s} ${r2.hint ? import_picocolors3.default.dim(`(${r2.hint})`) : ""}`;
      case "cancelled":
        return `${import_picocolors3.default.strikethrough(import_picocolors3.default.dim(s))}`;
      default:
        return `${import_picocolors3.default.dim(P2)} ${import_picocolors3.default.dim(s)}`;
    }
  };
  return new LD({ options: t.options, initialValue: t.initialValue, render() {
    const r2 = `${import_picocolors3.default.gray(o)}
${b2(this.state)}  ${t.message}
`;
    switch (this.state) {
      case "submit":
        return `${r2}${import_picocolors3.default.gray(o)}  ${n(this.options[this.cursor], "selected")}`;
      case "cancel":
        return `${r2}${import_picocolors3.default.gray(o)}  ${n(this.options[this.cursor], "cancelled")}
${import_picocolors3.default.gray(o)}`;
      default:
        return `${r2}${import_picocolors3.default.cyan(o)}  ${G2({ cursor: this.cursor, options: this.options, maxItems: t.maxItems, style: (i, s) => n(i, s ? "active" : "inactive") }).join(`
${import_picocolors3.default.cyan(o)}  `)}
${import_picocolors3.default.cyan(d2)}
`;
    }
  } }).prompt();
};
var xe = (t = "") => {
  process.stdout.write(`${import_picocolors3.default.gray(d2)}  ${import_picocolors3.default.red(t)}

`);
};
var Ie = (t = "") => {
  process.stdout.write(`${import_picocolors3.default.gray(ue)}  ${t}
`);
};
var Se = (t = "") => {
  process.stdout.write(`${import_picocolors3.default.gray(o)}
${import_picocolors3.default.gray(d2)}  ${t}

`);
};
var J2 = `${import_picocolors3.default.gray(o)}  `;

// src/core/registry.ts
import { randomUUID } from "node:crypto";
import { constants, copyFileSync, existsSync as existsSync9, lstatSync, readdirSync as readdirSync4, statSync as statSync5, unlinkSync } from "node:fs";
import { isAbsolute as isAbsolute4, join as join7, resolve as resolve9 } from "node:path";
var VALID_MODES = /* @__PURE__ */ new Set(["ro", "rw"]);
var VALID_SPAWN = /* @__PURE__ */ new Set(["allowed", "forbidden"]);
var BOT_NAME_RE = /^[a-z0-9][a-z0-9_-]*$/;
function validateBotName(name) {
  if (!BOT_NAME_RE.test(name)) {
    throw new Error(
      `Invalid bot name "${name}": use lowercase letters, digits, hyphens, or underscores.`
    );
  }
}
function isDir2(targetPath) {
  return existsSync9(targetPath) && statSync5(targetPath).isDirectory();
}
function isFile(targetPath) {
  return existsSync9(targetPath) && statSync5(targetPath).isFile();
}
function resolveSkillPath(botDir, entry) {
  return isAbsolute4(entry) ? entry : resolve9(botDir, entry);
}
var LOCAL_INSTRUCTIONS = "AGENTS.local.md";
var LEGACY_MEMORY = "memory.local.md";
function migrateBotInstructions(paths) {
  const migrated = [];
  for (const root2 of [paths.botsDir, paths.localBotsDir]) {
    if (!isDir2(root2)) continue;
    for (const entry of readdirSync4(root2, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
      const dir = join7(root2, entry.name);
      const from = join7(dir, LEGACY_MEMORY);
      const to = join7(dir, LOCAL_INSTRUCTIONS);
      if (!lstatSync(from, { throwIfNoEntry: false })?.isFile() || existsSync9(to)) continue;
      const backup = join7(paths.runtimeDir, `instructions-${entry.name}-${randomUUID()}.local.md`);
      copyFileSync(from, backup, constants.COPYFILE_EXCL);
      copyFileSync(from, to, constants.COPYFILE_EXCL);
      unlinkSync(from);
      migrated.push({ from, to, backup });
    }
  }
  return migrated;
}
function loadBotFromDir(botDir, name, source, paths) {
  const configFile = join7(botDir, "bot.jsonc");
  const agentsFile = join7(botDir, "AGENTS.md");
  const localSkillsDir = join7(botDir, "skills");
  const local = join7(botDir, LOCAL_INSTRUCTIONS);
  const legacy = join7(botDir, LEGACY_MEMORY);
  const memoryFile = !existsSync9(local) && isFile(legacy) ? legacy : local;
  const hasConfig = isFile(configFile);
  const hasAgents = isFile(agentsFile);
  const hasLocalSkills = isDir2(localSkillsDir);
  if (!hasConfig && !hasAgents && !hasLocalSkills) {
    return null;
  }
  const raw = hasConfig ? readJsoncFile(configFile) : {};
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new Error(`Invalid bot config (${configFile}): expected a JSON object.`);
  }
  const modeRaw = raw.mode ?? "rw";
  if (!VALID_MODES.has(modeRaw)) {
    throw new Error(`Invalid mode "${modeRaw}" in ${configFile}: expected "ro" or "rw".`);
  }
  const spawnRaw = raw.spawn ?? "forbidden";
  if (!VALID_SPAWN.has(spawnRaw)) {
    throw new Error(`Invalid spawn "${spawnRaw}" in ${configFile}: expected "allowed" or "forbidden".`);
  }
  const skillPaths = [];
  if (hasLocalSkills) {
    skillPaths.push(localSkillsDir);
  }
  if (Array.isArray(raw.skills)) {
    for (const entry of raw.skills) {
      if (typeof entry !== "string" || entry.trim() === "") {
        throw new Error(`Invalid skill entry in ${configFile}: expected non-empty string.`);
      }
      const abs = resolveSkillPath(botDir, entry);
      if (!skillPaths.includes(abs)) {
        skillPaths.push(abs);
      }
    }
  }
  if (raw.board !== void 0 && typeof raw.board !== "boolean") {
    throw new Error(`Invalid board in ${configFile}: expected a boolean.`);
  }
  const tools = Array.isArray(raw.tools) ? raw.tools.map(String) : null;
  const excludeTools = Array.isArray(raw.excludeTools) ? raw.excludeTools.map(String) : [];
  return {
    name,
    source,
    home: paths.home,
    dir: botDir,
    configFile: hasConfig ? configFile : null,
    agentsFile: hasAgents ? agentsFile : null,
    skillsDir: hasLocalSkills ? localSkillsDir : null,
    memoryPath: memoryFile,
    memoryFile: isFile(memoryFile) ? memoryFile : null,
    sessionsDir: join7(paths.sessionsDir, name),
    description: typeof raw.description === "string" ? raw.description : "",
    role: typeof raw.role === "string" && raw.role.trim() ? raw.role.trim() : name,
    mode: modeRaw,
    spawn: spawnRaw,
    inheritCwdContext: raw.inheritCwdContext !== false,
    includeBotsSkill: raw.includeBotsSkill !== false,
    board: typeof raw.board === "boolean" ? raw.board : null,
    skillPaths,
    tools,
    excludeTools
  };
}
function scanBotsRoot(dirPath, source, paths, resultMap) {
  if (!isDir2(dirPath)) return;
  for (const entry of readdirSync4(dirPath, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    if (entry.name.startsWith(".")) continue;
    const botDir = join7(dirPath, entry.name);
    const bot = loadBotFromDir(botDir, entry.name, source, paths);
    if (bot) {
      resultMap.set(entry.name, bot);
    }
  }
}
function listBots(homeOpts) {
  const paths = resolveBotsPaths(homeOpts);
  const byName = /* @__PURE__ */ new Map();
  scanBotsRoot(paths.botsDir, "shared", paths, byName);
  scanBotsRoot(paths.localBotsDir, "local", paths, byName);
  return [...byName.values()].sort((a, b3) => a.name.localeCompare(b3.name));
}
function getBot(name, homeOpts) {
  const bots = listBots(homeOpts);
  const found = bots.find((b3) => b3.name === name);
  if (!found) {
    const available = bots.map((b3) => b3.name).join(", ") || "(none)";
    throw new Error(`Unknown bot "${name}". Available bots: ${available}`);
  }
  return found;
}

// src/core/teams.ts
import { randomUUID as randomUUID2 } from "node:crypto";
import { existsSync as existsSync12, mkdirSync as mkdirSync6, readdirSync as readdirSync5, statSync as statSync6, writeFileSync as writeFileSync5 } from "node:fs";
import { join as join8 } from "node:path";

// src/core/docs-store.ts
import { existsSync as existsSync10, mkdirSync as mkdirSync5, readFileSync as readFileSync9, writeFileSync as writeFileSync4 } from "node:fs";
import { basename as basename3, dirname as dirname7 } from "node:path";
function assertCanWriteTracked(callerCwd, homeOpts, actionDescription) {
  const paths = resolveBotsPaths(homeOpts);
  if (!isInsideBotsHome(callerCwd, paths.home)) {
    const boundary = isPersonalWorkspace(paths.home) ? paths.metaDir : paths.home;
    throw new Error(
      `Permission denied: ${actionDescription} modifies tracked files under "${boundary}" and is only allowed when invoked inside that workspace (current cwd: ${callerCwd}). From external workspaces, use "bots memory" or "bots repo" to update local memory.`
    );
  }
}
function resolveMemoryFile(bot, file) {
  if (file === void 0) return bot.memoryPath;
  if (!basename3(file).includes(".local.")) {
    throw new Error(
      `Bot memory files must follow the "*.local.*" naming convention (got "${file}") so they stay ignored by .herdr-bots/.gitignore.`
    );
  }
  return safeJoinInside(bot.dir, file);
}
function readBotMemory(botName, { file, homeOpts } = {}) {
  const bot = getBot(botName, homeOpts);
  const targetFile = resolveMemoryFile(bot, file);
  if (!existsSync10(targetFile)) {
    throw new Error(`Bot memory file not found: ${targetFile}`);
  }
  return {
    bot: bot.name,
    home: bot.home,
    file: targetFile,
    content: readFileSync9(targetFile, "utf8")
  };
}
function writeBotMemory(botName, {
  file,
  content,
  append = false,
  homeOpts
}) {
  if (typeof content !== "string") {
    throw new Error("Missing content to write.");
  }
  const bot = getBot(botName, homeOpts);
  const targetFile = resolveMemoryFile(bot, file);
  mkdirSync5(dirname7(targetFile), { recursive: true });
  if (append && existsSync10(targetFile)) {
    const existing = readFileSync9(targetFile, "utf8");
    const sep3 = existing.length === 0 || existing.endsWith("\n") ? "" : "\n";
    writeFileSync4(targetFile, `${existing}${sep3}${content}`, "utf8");
  } else {
    writeFileSync4(targetFile, content, "utf8");
  }
  return {
    bot: bot.name,
    home: bot.home,
    file: targetFile,
    append: Boolean(append)
  };
}
function readBotDoc(botName, { file = "AGENTS.md", homeOpts } = {}) {
  const bot = getBot(botName, homeOpts);
  const targetFile = safeJoinInside(bot.dir, file);
  if (!existsSync10(targetFile)) {
    throw new Error(`Bot document not found: ${targetFile}`);
  }
  return {
    bot: bot.name,
    source: bot.source,
    home: bot.home,
    file: targetFile,
    content: readFileSync9(targetFile, "utf8")
  };
}
function writeBotDoc(botName, {
  file = "AGENTS.md",
  content,
  append = false,
  callerCwd = process.cwd(),
  homeOpts
}) {
  if (typeof content !== "string") {
    throw new Error("Missing content to write.");
  }
  const bot = getBot(botName, homeOpts);
  if (bot.source === "shared") {
    assertCanWriteTracked(callerCwd, bot.home, `writing "${file}" in shared bot "${bot.name}"`);
  }
  const targetFile = safeJoinInside(bot.dir, file);
  const nextContent = append && existsSync10(targetFile) ? (() => {
    const existing = readFileSync9(targetFile, "utf8");
    const sep3 = existing.length === 0 || existing.endsWith("\n") ? "" : "\n";
    return `${existing}${sep3}${content}`;
  })() : content;
  if (basename3(targetFile) === "bot.jsonc") {
    const parsed = parseJsonc(nextContent, targetFile);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("Invalid bot.jsonc content: expected a JSON object.");
    }
  }
  mkdirSync5(dirname7(targetFile), { recursive: true });
  writeFileSync4(targetFile, nextContent, "utf8");
  return {
    bot: bot.name,
    source: bot.source,
    home: bot.home,
    file: targetFile,
    append: Boolean(append)
  };
}

// src/core/peers.ts
import { existsSync as existsSync11 } from "node:fs";
import { basename as basename4, dirname as dirname8, isAbsolute as isAbsolute5, resolve as resolve10 } from "node:path";
function pathsForRef(homeOpts, callerCwd) {
  if (typeof homeOpts === "string") return resolveBotsPaths({ homeDir: homeOpts, callerCwd });
  if (homeOpts && typeof homeOpts === "object") return resolveBotsPaths({ callerCwd, ...homeOpts });
  return resolveBotsPaths({ callerCwd });
}
function resolvePeerTarget(target2, baseDir) {
  const expanded = expandTilde(target2.trim());
  const abs = isAbsolute5(expanded) ? expanded : resolve10(baseDir, expanded);
  return normalizeHomePath(abs);
}
function readPeersFile(filePath, baseHome) {
  if (!existsSync11(filePath)) return {};
  const raw = readJsoncFile(filePath);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error(`Invalid peers config (${filePath}): expected a JSON object.`);
  }
  const map = raw.peers && typeof raw.peers === "object" && !Array.isArray(raw.peers) ? raw.peers : raw;
  const out = {};
  for (const [alias, target2] of Object.entries(map)) {
    if (alias === "peers" || map === raw && alias === "$schema") continue;
    if (typeof target2 !== "string" || !target2.trim()) {
      throw new Error(`Invalid peer target for "${alias}" in ${filePath}: expected non-empty string.`);
    }
    out[alias] = resolvePeerTarget(target2, baseHome);
  }
  return out;
}
function configPeerBase(file) {
  const dir = dirname8(file);
  return basename4(dir) === ".herdr-bots" ? dirname8(dir) : dir;
}
function readConfigPeers(peers, file) {
  if (!peers) return {};
  const base = configPeerBase(file);
  const out = {};
  for (const [alias, target2] of Object.entries(peers)) {
    out[alias] = resolvePeerTarget(target2, base);
  }
  return out;
}
function loadPeers(homeOpts) {
  const paths = resolveBotsPaths(homeOpts);
  const config = loadConfig(homeOpts);
  const out = readPeersFile(paths.peersFile, paths.home);
  for (const layer of config.layers) {
    Object.assign(out, readConfigPeers(layer.peers, layer.file));
  }
  return out;
}
function looksLikePath(spec) {
  return spec.startsWith(".") || spec.startsWith("/") || spec.startsWith("~") || spec.includes("/") || spec.includes("\\");
}
function parseBotRef(rawRef, { homeOpts, callerCwd = process.cwd() } = {}) {
  if (!rawRef || typeof rawRef !== "string") {
    throw new Error("Expected a non-empty bot reference.");
  }
  const colonIdx = rawRef.lastIndexOf(":");
  if (colonIdx === -1) {
    const current = pathsForRef(homeOpts, callerCwd);
    return {
      raw: rawRef,
      botName: rawRef,
      peerLabel: null,
      targetHome: current.home,
      callerHome: current.home,
      isExternalPeer: false
    };
  }
  const targetSpec = rawRef.slice(0, colonIdx).trim();
  const botName = rawRef.slice(colonIdx + 1).trim();
  if (!targetSpec || !botName) {
    throw new Error(`Invalid bot reference "${rawRef}": expected "<bot>" or "<peer-or-path>:<bot>".`);
  }
  let callerHome = null;
  let peers = {};
  try {
    const current = pathsForRef(homeOpts, callerCwd);
    callerHome = current.home;
    peers = loadPeers(homeOpts ?? { callerCwd });
  } catch (err) {
    if (!looksLikePath(targetSpec)) {
      throw err;
    }
  }
  if (peers[targetSpec]) {
    const peerHome = peers[targetSpec];
    return {
      raw: rawRef,
      botName,
      peerLabel: targetSpec,
      targetHome: peerHome,
      callerHome: callerHome ?? peerHome,
      isExternalPeer: callerHome ? peerHome !== callerHome : false
    };
  }
  if (looksLikePath(targetSpec)) {
    const expanded = expandTilde(targetSpec);
    const abs = isAbsolute5(expanded) ? expanded : resolve10(callerCwd, expanded);
    const peerHome = normalizeHomePath(abs);
    return {
      raw: rawRef,
      botName,
      peerLabel: targetSpec,
      targetHome: peerHome,
      callerHome: callerHome ?? peerHome,
      isExternalPeer: callerHome ? peerHome !== callerHome : false
    };
  }
  const availablePeers = Object.keys(peers).join(", ") || "(none)";
  throw new Error(
    `Unknown peer alias "${targetSpec}" in "${rawRef}". Available peers: ${availablePeers}. Define aliases in .herdr-bots/peers.jsonc or peers in .herdr-bots/config.local.jsonc, or pass a path like "../other-repo:${botName}".`
  );
}

// src/core/teams.ts
function checkName(name, kind) {
  if (typeof name !== "string" || !/^[a-z0-9][a-z0-9_-]*$/.test(name)) {
    throw new Error(`Invalid ${kind} name: ${String(name)}`);
  }
}
function fields(raw, where, allowed) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error(`${where}: expected an object`);
  const extra = allowed && Object.keys(raw).find((k3) => !allowed.includes(k3));
  if (extra !== void 0) throw new Error(`${where}: unknown property "${extra}"`);
  return raw;
}
function names(value, field) {
  if (value === void 0) return [];
  if (!Array.isArray(value)) throw new Error(`${field}: expected an array`);
  for (const item of value) checkName(item, field);
  return [...new Set(value)];
}
function root(paths, source) {
  return join8(paths.metaDir, source === "local" ? "teams.local" : "teams");
}
function teamNames(paths) {
  const result = /* @__PURE__ */ new Set();
  for (const source of ["shared", "local"]) {
    const dir = root(paths, source);
    if (!existsSync12(dir)) continue;
    for (const item of readdirSync5(dir, { withFileTypes: true })) {
      if (item.isDirectory() && !item.name.startsWith(".") && existsSync12(join8(dir, item.name, "team.jsonc"))) {
        result.add(item.name);
      }
    }
  }
  return [...result].sort();
}
function loadTeam(paths, name, config = loadConfig(paths.home)) {
  checkName(name, "team");
  const source = existsSync12(join8(root(paths, "local"), name, "team.jsonc")) ? "local" : "shared";
  const dir = join8(root(paths, source), name);
  const file = join8(dir, "team.jsonc");
  if (!existsSync12(file)) throw new Error(`Unknown team "${name}". Run bots team ls.`);
  const raw = fields(readJsoncFile(file), file, ["$schema", "description", "leader", "roles"]);
  const { leader, description = "" } = raw;
  checkName(leader, "leader");
  if (typeof description !== "string") throw new Error(`${file}: invalid description`);
  const definitions = fields(raw.roles, `${file} roles`);
  if (!Object.hasOwn(definitions, leader)) throw new Error(`${file}: unknown leader "${leader}"`);
  const roles = /* @__PURE__ */ Object.create(null);
  for (const layer of config.layers) {
    for (const id of Object.keys(layer.roles ?? {})) {
      const [teamName, key] = id.split("/");
      if (teamName !== name) continue;
      if (!Object.hasOwn(definitions, key)) throw new Error(`${layer.file}: unknown role ${name}.${key}`);
    }
  }
  for (const [role, value] of Object.entries(definitions)) {
    checkName(role, "role");
    const where = `${file} roles.${role}`;
    const spec = fields(value, where, ["bot", "mode", "spawn", "skills"]);
    if (typeof spec.bot !== "string" || !spec.bot.trim()) throw new Error(`${where}: expected a bot reference`);
    let bot = spec.bot;
    for (const { entry } of roleOverrides(config, { team: name, role })) bot = entry.bot ?? bot;
    const ref = parseBotRef(bot, { homeOpts: paths.home, callerCwd: paths.home });
    const member = getBot(ref.botName, ref.targetHome);
    const mode = spec.mode ?? member.mode;
    if (mode !== "rw" && mode !== "ro") throw new Error(`${where}: invalid mode`);
    if (mode === "rw" && member.mode === "ro") throw new Error(`${where}: cannot widen read-only bot ${bot}`);
    const spawn5 = names(spec.spawn, where + ".spawn");
    if (spawn5.length && member.spawn === "forbidden") throw new Error(`${where}: spawn forbidden for ${bot}`);
    for (const child of spawn5) {
      if (!Object.hasOwn(definitions, child)) throw new Error(`${where}: unknown child role ${child}`);
    }
    const skills = names(spec.skills, where + ".skills");
    for (const skill of skills) {
      const path2 = join8(dir, "skills", skill, "SKILL.md");
      if (!statSync6(path2, { throwIfNoEntry: false })?.isFile()) throw new Error(`${where}: missing ${path2}`);
    }
    roles[role] = { bot, mode, spawn: spawn5, skills };
  }
  const visited = /* @__PURE__ */ new Set();
  function visit2(key) {
    if (visited.has(key)) return;
    visited.add(key);
    roles[key].spawn.forEach(visit2);
  }
  visit2(leader);
  const orphan = Object.keys(roles).find((role) => !visited.has(role));
  if (orphan) throw new Error(`${file}: role ${orphan} is unreachable from ${leader}`);
  return { name, dir, source, description, leader, roles };
}
function resolveMember(paths, config, teamName, requestedRole) {
  const inherited = !teamName;
  const name = teamName ?? process.env.BOTS_CURRENT_TEAM;
  if (!name) throw new Error("--role requires a team session. Preview with bots team resolve <team> --role <role>.");
  const team = loadTeam(paths, name, config);
  const role = requestedRole ?? team.leader;
  const member = team.roles[role];
  if (!member) throw new Error(`Unknown role ${name}.${role}`);
  const runId = inherited ? process.env.BOTS_TEAM_RUN_ID : randomUUID2();
  if (!runId || !/^[a-f0-9-]{36}$/.test(runId)) throw new Error("Invalid team run ID");
  if (inherited) {
    const parent = process.env.BOTS_CURRENT_ROLE ?? "";
    const allowed = process.env.BOTS_TEAM_SPAWN?.split(",") ?? [];
    if (paths.home !== process.env.HERDR_BOTS_HOME || !team.roles[parent]?.spawn.includes(role) || !allowed.includes(role)) {
      throw new Error(`Team ${name}: ${parent} cannot spawn ${role}`);
    }
  }
  const promptFiles = [];
  for (const layer of ["team", "role"]) {
    const dir = layer === "team" ? team.dir : join8(team.dir, "roles", role);
    const label = layer === "team" ? `Team ${name}` : `Role ${role}`;
    const shared = join8(dir, "AGENTS.md");
    const local = join8(dir, LOCAL_INSTRUCTIONS);
    if (existsSync12(shared)) promptFiles.push({ layer, label, path: shared });
    if (existsSync12(local)) promptFiles.push({ layer: `${layer}-local`, label: `${label} local`, path: local });
  }
  const skillPaths = member.skills.map((skill) => join8(team.dir, "skills", skill));
  return { ...member, team: name, dir: team.dir, role, runId, promptFiles, skillPaths };
}
function initTeam(paths, name, bot, local) {
  checkName(name, "team");
  if (!local) assertCanWriteTracked(process.cwd(), paths.home, `creating shared team "${name}"`);
  const ref = parseBotRef(bot, { homeOpts: paths.home, callerCwd: paths.home });
  getBot(ref.botName, ref.targetHome);
  const base = root(paths, local ? "local" : "shared");
  const dir = join8(base, name);
  mkdirSync6(base, { recursive: true });
  mkdirSync6(dir);
  const config = { $schema: "../../runtime/schemas/team.schema.json", leader: "leader", roles: { leader: { bot, spawn: [], skills: [] } } };
  writeFileSync5(join8(dir, "team.jsonc"), JSON.stringify(config, null, 2) + "\n");
  writeFileSync5(join8(dir, "AGENTS.md"), `# ${name}

Follow the target project's instructions and the assigned role.
`);
  mkdirSync6(join8(dir, "roles/leader"), { recursive: true });
  writeFileSync5(join8(dir, "roles/leader/AGENTS.md"), "# Leader\n\nCoordinate this team's work and verify the result.\n");
  mkdirSync6(join8(dir, "skills"));
  return dir;
}

// src/commands/config.ts
function target(paths, config, bot, id) {
  if (!id) return { path: bot ? ["bots", bot, "launch"] : ["defaults", "launch"], botRef: bot };
  const [team, role, ...extra] = id.split("/");
  if (!role || extra.length) throw new Error("Expected --role <team/role>.");
  const member = loadTeam(paths, team, config).roles[role];
  if (!member) throw new Error(`Unknown role ${id}`);
  return { path: ["roles", id, "launch"], botRef: member.bot, role: { team, role } };
}
function describe(paths, config, bot, id) {
  const selected = target(paths, config, bot, id);
  const { envSource, ...launch } = resolveLaunch(config, selected);
  return { file: config.file, chain: config.layers.map((l2) => l2.file), target: selected.path.join("."), launch };
}
function printSummary({ target: target2, launch }) {
  const { matchedBy, sourceFile, name, ...settings } = launch;
  const via = target2 === matchedBy || target2 === matchedBy + ".launch" ? "" : " via " + matchedBy + ".launch";
  const reference = name && target2 !== "launches." + name ? " \u2192 launches." + name : "";
  console.log(target2 + via + reference);
  if (sourceFile) console.log(`Source: ${sourceFile}`);
  console.log(JSON.stringify(settings, (key, v2) => {
    if (key === "envSource" || v2 === null || Array.isArray(v2) && !v2.length) return void 0;
    return v2;
  }, 2));
}
function editLaunch(paths, before, path2, value) {
  const edits = modify(before, path2, value, {
    formattingOptions: { insertSpaces: true, tabSize: 2, eol: before.includes("\r\n") ? "\r\n" : "\n" }
  });
  const after = applyEdits(before, edits);
  const config = loadConfig(paths.home, after);
  return { after, config };
}
function saveConfig(file, before, after) {
  const temp = file + "." + randomUUID3() + ".tmp";
  try {
    writeFileSync6(temp, after, { mode: 384, flag: "wx" });
    if (!lstatSync2(file).isFile() || readFileSync10(file, "utf8") !== before) {
      throw new Error("Config changed or is a symlink. Review the file and try again.");
    }
    renameSync2(temp, file);
  } finally {
    rmSync4(temp, { force: true });
  }
}
var aborted = /* @__PURE__ */ Symbol("cancelled");
async function ask(answer) {
  const value = await answer;
  if (pD(value)) throw aborted;
  return value;
}
function validateNewLaunch(config, name) {
  if (!launchName.test(name)) return "Use lowercase letters, digits, _ or - and start with a letter or digit.";
  if (config.namedLaunches.has(name)) return `launches.${name} already exists.`;
}
function launchOptions(config, editDefinitions = false) {
  return [...config.namedLaunches.keys()].sort().map((name) => ({
    label: "launches." + name,
    value: "launch:" + name,
    ...editDefinitions && { hint: config.namedLaunches.get(name).sourceFile === config.file ? "edit" : "override locally" }
  }));
}
async function edit(paths, bot, id) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error("config --edit requires an interactive terminal.");
  const file = paths.localConfigFile;
  const before = readFileSync10(file, "utf8");
  const config = loadConfig(paths.home, before);
  const local = config.layers.at(-1);
  let definition;
  Ie(`Edit launch in ${file}`);
  if (!bot && !id) {
    const selection = await ask(ve({
      message: "Choose a launch to configure",
      options: [
        { label: "Workspace default", value: "default" },
        { label: "Create named launch", value: "new" },
        ...launchOptions(config, true),
        ...listBots(paths.home).map((b3) => ({ label: "Bot \xB7 " + b3.name, value: "bot:" + b3.name })),
        ...teamNames(paths).flatMap((name) => Object.keys(loadTeam(paths, name, config).roles).map((role) => ({ label: "Role \xB7 " + name + "/" + role, value: "role:" + name + "/" + role })))
      ]
    }));
    if (selection === "new") {
      definition = await ask(he({ message: "Launch name", validate: (name) => validateNewLaunch(config, name) }));
    }
    if (selection.startsWith("launch:")) definition = selection.slice(7);
    if (selection.startsWith("bot:")) bot = selection.slice(4);
    if (selection.startsWith("role:")) id = selection.slice(5);
  }
  const path2 = definition ? ["launches", definition] : target(paths, config, bot, id).path;
  const old = definition ? local.launches?.[definition] : (id ? local.roles?.[id] : bot ? local.bots?.[bot] : local.defaults)?.launch;
  const choice = await ask(ve({
    message: `Set ${path2.join(".")} (replaces the whole launch)`,
    initialValue: typeof old === "string" ? "launch:" + old : old?.cli,
    options: [
      ...new AdapterRegistry(paths.metaDir).names.map((value) => ({ label: value, value })),
      ...definition ? [] : launchOptions(config)
    ]
  }));
  let binding;
  if (choice.startsWith("launch:")) binding = choice.slice(7);
  else {
    const launch = typeof old === "object" && old.cli === choice ? { ...old } : { cli: choice };
    for (const field of ["model", "provider", "thinking", "command"]) {
      const value = (await ask(he({ message: field + " (optional)", initialValue: launch[field] ?? "", defaultValue: "" })) ?? "").trim();
      if (value) launch[field] = value;
      else delete launch[field];
    }
    const args = await ask(he({
      message: "Additional arguments as a JSON array (visible in process listings)",
      initialValue: JSON.stringify(launch.args ?? []),
      validate: (raw) => {
        try {
          const a = JSON.parse(raw);
          if (Array.isArray(a) && a.every((v2) => typeof v2 === "string")) return;
        } catch {
        }
        return 'Use an array of strings, e.g. ["--verbose"]';
      }
    }));
    const extra = JSON.parse(args);
    if (extra.length) launch.args = extra;
    else delete launch.args;
    const keys = Object.keys(launch.env ?? {});
    if (await ask(ye({ message: `Replace environment variables (${keys.join(", ") || "none"})?`, initialValue: false }))) {
      const environment = /* @__PURE__ */ Object.create(null);
      while (true) {
        const name = (await ask(he({ message: "Variable name (empty to finish)", defaultValue: "" })) ?? "").trim();
        if (!name) break;
        const value = await ask(ge({
          message: `${name} (stored in plain text in local config)`,
          mask: "*",
          validate: (value2) => value2 ? void 0 : "Enter a value"
        }));
        environment[name] = value;
      }
      if (Object.keys(environment).length) launch.env = environment;
      else delete launch.env;
    }
    binding = launch;
  }
  const { after, config: candidate } = editLaunch(paths, before, path2, binding);
  if (definition) {
    printSummary({ target: path2.join("."), launch: candidate.namedLaunches.get(definition) });
  } else {
    printSummary(describe(paths, candidate, bot, id));
  }
  if (!await ask(ye({ message: "Save this launch?", initialValue: false }))) throw aborted;
  saveConfig(file, before, after);
  Se("Saved. Start a new session to use the change.");
}
function registerConfigCommand(program2) {
  addWorkspaceOption(program2.command("config [bot-ref]").description("Inspect the default, bot or team launch. Use --edit for interactive changes.")).option("--role <team/role>", "Select a team role").option("--edit", "Create, edit or select a launch interactively with confirmation").option("--json", "Show the effective launch and source without environment values").action(async (bot, opts) => {
    if (bot && opts.role) throw new Error("Choose a bot or --role.");
    if (opts.edit && opts.json) throw new Error("Choose --edit or --json.");
    const paths = resolveBotsPaths(workspaceHomeOpts(opts));
    if (opts.edit) {
      try {
        await edit(paths, bot, opts.role);
      } catch (error) {
        if (error !== aborted) throw error;
        xe("No changes saved.");
      }
      return;
    }
    const config = loadConfig(paths.home);
    const summary = describe(paths, config, bot, opts.role);
    if (opts.json) return console.log(JSON.stringify(summary, null, 2));
    printSummary(summary);
    console.log("Use bots config --edit to configure a launch.");
  });
}

// src/commands/doc.ts
function registerDocCommand(program2) {
  const doc = program2.command("doc").description("Read or edit bot definition files (writing shared bots/ requires its repo cwd)");
  doc.command("read <bot-ref>").description("Read a document inside a bot directory").option("--home <dir>", "Explicit workspace directory").option("-g, --global", "Use the personal workspace ~/.herdr-bots/").option("--file <relPath>", "Relative file inside bot directory", "AGENTS.md").action((botRef, opts) => {
    const ref = parseBotRef(botRef, {
      homeOpts: workspaceHomeOpts(opts),
      callerCwd: process.cwd()
    });
    const result = readBotDoc(ref.botName, { file: opts.file, homeOpts: ref.targetHome });
    process.stdout.write(result.content);
    if (!result.content.endsWith("\n")) process.stdout.write("\n");
  });
  doc.command("write <bot-ref>").description("Write or append a file inside a bot directory (validates bot.jsonc)").option("--home <dir>", "Explicit workspace directory").option("-g, --global", "Use the personal workspace ~/.herdr-bots/").option("--file <relPath>", "Relative file inside bot directory", "AGENTS.md").option("--content <text>", "Content to write (otherwise read from stdin)").option("--append", "Append instead of overwriting", false).action((botRef, opts) => {
    const ref = parseBotRef(botRef, {
      homeOpts: workspaceHomeOpts(opts),
      callerCwd: process.cwd()
    });
    const content = readContentInput(opts.content);
    const result = writeBotDoc(ref.botName, {
      file: opts.file,
      content,
      append: Boolean(opts.append),
      callerCwd: process.cwd(),
      homeOpts: ref.targetHome
    });
    console.log(`${result.append ? "Appended" : "Wrote"} ${result.file}`);
  });
}

// src/commands/doctor.ts
var import_picocolors4 = __toESM(require_picocolors(), 1);

// src/core/runner.ts
import { createHash as createHash5, randomUUID as randomUUID4 } from "node:crypto";
import {
  chmodSync as chmodSync2,
  copyFileSync as copyFileSync2,
  cpSync,
  existsSync as existsSync14,
  mkdirSync as mkdirSync7,
  readFileSync as readFileSync13,
  realpathSync as realpathSync7,
  renameSync as renameSync3,
  rmSync as rmSync5,
  statSync as statSync10,
  writeFileSync as writeFileSync7
} from "node:fs";
import { spawnSync as spawnSync4 } from "node:child_process";
import { basename as basename6, delimiter, dirname as dirname11, join as join11, resolve as resolve13 } from "node:path";

// src/adapters/index.ts
import { createHash as createHash2 } from "node:crypto";
import { existsSync as existsSync13, readFileSync as readFileSync11, readdirSync as readdirSync6, statSync as statSync8 } from "node:fs";
import { basename as basename5, dirname as dirname9, join as join9, resolve as resolve11 } from "node:path";

// src/core/project-trust.ts
import { realpathSync as realpathSync5, statSync as statSync7 } from "node:fs";
import { isAbsolute as isAbsolute6, relative as relative4, sep as sep2 } from "node:path";
function canonicalDirectory(path2) {
  try {
    const real = realpathSync5.native(path2);
    return statSync7(real).isDirectory() ? real : null;
  } catch {
    return null;
  }
}
function matchRoot(cwd, roots) {
  if (!roots.length) return null;
  const target2 = canonicalDirectory(cwd);
  if (!target2) return null;
  for (const path2 of roots) {
    const root2 = canonicalDirectory(path2);
    if (!root2) continue;
    const rel = relative4(root2, target2);
    if (!isAbsolute6(rel) && rel !== ".." && !rel.startsWith(".." + sep2)) return root2;
  }
  return null;
}
function projectTrustSupport(adapter) {
  if (adapter.capabilities.includes("project-trust")) return "full";
  if (adapter.capabilities.includes("project-trust-grant")) return "grant";
  return "native";
}
function resolveProjectTrust(adapter, cwd, requested = "inherit", roots = []) {
  const matchedRoot = requested === "inherit" ? matchRoot(cwd, roots) : null;
  const decision = matchedRoot ? "always" : requested;
  const support = projectTrustSupport(adapter);
  const supported = support === "full" || support === "grant" && decision !== "never";
  if (!supported && decision !== "inherit") {
    const reason = `Adapter "${adapter.name}" does not support per-launch project trust`;
    if (decision === "never") throw new Error(`Adapter "${adapter.name}": Cannot enforce trust=never.`);
    return {
      requested,
      matchedRoot,
      supported,
      effective: "inherit",
      warning: `${reason}. Using native project trust. A prompt may require manual approval.`
    };
  }
  return { requested, matchedRoot, supported, effective: decision };
}

// src/adapters/index.ts
var SESSION_RULES_PATH = join9(ASSETS_DIR, "session-rules.md");
function readSessionRules() {
  const rules = readFileSync11(SESSION_RULES_PATH, "utf8").trim();
  if (!rules) throw new Error(`Empty session rules: ${SESSION_RULES_PATH}`);
  return rules;
}
function isDir3(targetPath) {
  return Boolean(targetPath && existsSync13(targetPath) && statSync8(targetPath).isDirectory());
}
function addUnique(list, item) {
  if (item && !list.includes(item)) {
    list.push(item);
  }
}
function hasSkillFile(directory) {
  return statSync8(join9(directory, "SKILL.md"), { throwIfNoEntry: false })?.isFile() ?? false;
}
function parseSkillFrontmatter(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
  if (!match) return {};
  const fields2 = {};
  const lines = match[1].split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const kv = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(lines[i]);
    if (!kv) continue;
    const key = kv[1];
    let value = kv[2].trim();
    if (/^[>|][+-]?$/.test(value) || value === "") {
      const folded = value.startsWith(">");
      const parts = [];
      while (i + 1 < lines.length && /^\s+/.test(lines[i + 1])) {
        i++;
        const line = lines[i].trim();
        if (line) parts.push(line);
      }
      value = parts.join(folded || value === "" ? " " : "\n");
    } else if (value.startsWith('"') && value.endsWith('"') || value.startsWith("'") && value.endsWith("'")) {
      value = value.slice(1, -1);
    }
    fields2[key] = value.replace(/\s+/g, " ").trim();
  }
  return fields2;
}
function discoverSkillIndex(skillPaths) {
  const entries = [];
  const seen = /* @__PURE__ */ new Set();
  function addSkill(file, directory) {
    const location = resolve11(file);
    if (seen.has(location)) return;
    seen.add(location);
    let frontmatter = {};
    try {
      frontmatter = parseSkillFrontmatter(readFileSync11(location, "utf8"));
    } catch {
    }
    const fallback = basename5(directory);
    entries.push({
      name: frontmatter.name || fallback,
      description: frontmatter.description || fallback,
      location
    });
  }
  for (const root2 of skillPaths) {
    const target2 = resolve11(root2);
    const info = statSync8(target2, { throwIfNoEntry: false });
    if (!info) continue;
    if (info.isFile()) {
      if (basename5(target2) === "SKILL.md") addSkill(target2, dirname9(target2));
      continue;
    }
    if (!info.isDirectory()) continue;
    if (hasSkillFile(target2)) {
      addSkill(join9(target2, "SKILL.md"), target2);
      continue;
    }
    let children;
    try {
      children = readdirSync6(target2, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const child of children.sort((a, b3) => a.name.localeCompare(b3.name))) {
      if (!child.isDirectory()) continue;
      const directory = join9(target2, child.name);
      if (hasSkillFile(directory)) addSkill(join9(directory, "SKILL.md"), directory);
    }
  }
  return entries;
}
var PROMPT_TAGS = {
  session: "session_rules",
  bot: "bot_instructions",
  "bot-memory": "bot_local_memory",
  repo: "repo_memory",
  team: "team_instructions",
  "team-local": "team_local_instructions",
  role: "role_instructions",
  "role-local": "role_local_instructions"
};
function xmlEscape(value) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
function renderComposedPrompt(plan) {
  const sections = plan.sources.map((source) => {
    const tag = PROMPT_TAGS[source.layer];
    const body = readFileSync11(source.path, "utf8").trim();
    return `<${tag} source="${xmlEscape(source.path)}">
${body}
</${tag}>`;
  });
  let rendered = `<herdr_bots_context>
${sections.join("\n")}
</herdr_bots_context>
`;
  if (plan.skills !== void 0) {
    const entries = plan.skills.map(
      (skill) => [
        "  <skill>",
        `    <name>${xmlEscape(skill.name)}</name>`,
        `    <description>${xmlEscape(skill.description)}</description>`,
        `    <location>${xmlEscape(skill.location)}</location>`,
        "  </skill>"
      ].join("\n")
    );
    rendered += [
      "<available_skills>",
      "Read a skill's SKILL.md only when a task matches its description; load skills progressively instead of loading every file up front.",
      ...entries,
      "</available_skills>",
      ""
    ].join("\n");
  }
  return rendered;
}
function addSkills(paths, missing, roots, selection = true) {
  if (!selection) return;
  if (selection === true) {
    for (const root2 of roots) addUnique(existsSync13(root2) ? paths : missing, root2);
    return;
  }
  const pending = new Set(selection);
  for (const root2 of roots) {
    if (pending.size === 0) break;
    const directory = basename5(root2) === "SKILL.md" ? dirname9(root2) : root2;
    if (hasSkillFile(directory)) {
      if (pending.delete(basename5(directory))) addUnique(paths, root2);
      continue;
    }
    for (const name of pending) {
      const dir = join9(root2, name);
      if (hasSkillFile(dir)) {
        addUnique(paths, dir);
        pending.delete(name);
      }
    }
  }
  for (const name of pending) addUnique(missing, roots.length ? join9(roots[0], name) : name);
}
function composeContext({
  bot,
  cwd,
  repoContext = null,
  settings = {},
  homeOpts
}) {
  const paths = resolveBotsPaths(homeOpts);
  const promptFiles = [
    { layer: "session", label: "Session rules", path: SESSION_RULES_PATH }
  ];
  const skillPaths = [];
  const missingSkillPaths = [];
  if (settings.context?.bot !== false && bot.agentsFile) {
    promptFiles.push({ layer: "bot", label: "Bot Persona", path: bot.agentsFile });
  }
  if (settings.context?.bot !== false && bot.memoryFile) {
    promptFiles.push({ layer: "bot-memory", label: "Bot Local Instructions", path: bot.memoryFile });
  }
  if (settings.context?.repo !== false && repoContext?.agentsFile) {
    promptFiles.push({
      layer: "repo",
      label: "Target Repo Local Memory (Secondary to Target Repo Docs)",
      path: repoContext.agentsFile
    });
  }
  if (bot.includeBotsSkill && isDir3(paths.botsCliSkillDir)) {
    addUnique(skillPaths, paths.botsCliSkillDir);
  }
  addSkills(skillPaths, missingSkillPaths, bot.skillPaths, settings.skills?.bot);
  if (repoContext && (repoContext.skillsDir || Array.isArray(settings.skills?.repo))) {
    const dir = repoContext.skillsDir ?? join9(repoContext.dir, "skills");
    addSkills(skillPaths, missingSkillPaths, [dir], settings.skills?.repo);
  }
  if (cwd) {
    const selection = settings.skills?.cwd ?? (bot.inheritCwdContext && !isInsideBotsHome(cwd, bot.home));
    const dir = join9(cwd, ".agents", "skills");
    if (selection && (Array.isArray(selection) || isDir3(dir))) {
      addSkills(skillPaths, missingSkillPaths, [dir], selection);
    }
  }
  return { promptFiles, skillPaths, missingSkillPaths };
}
function planSinglePromptFile(bot, promptFiles, homeOpts, options = {}) {
  if (promptFiles.length === 0) {
    return { path: null, composed: null };
  }
  const includeSkills = Boolean(options.includeSkills);
  if (!options.always && !includeSkills && promptFiles.length === 1) {
    return { path: promptFiles[0].path, composed: null };
  }
  const paths = resolveBotsPaths(homeOpts);
  const hash = createHash2("sha256").update(JSON.stringify({
    bot: bot.name,
    layout: options.layout ?? "file",
    sources: promptFiles.map((f) => [f.layer, f.path]),
    skills: includeSkills ? options.skillPaths ?? [] : null
  })).digest("hex").slice(0, 12);
  const outPath = options.layout === "agy" ? join9(paths.composedDir, `agy-${hash}`, "AGENTS.md") : join9(paths.composedDir, `composed-${bot.name}-${hash}.md`);
  const skills = includeSkills ? discoverSkillIndex(options.skillPaths ?? []) : void 0;
  return {
    path: outPath,
    composed: {
      outputPath: outPath,
      sources: promptFiles,
      ...skills !== void 0 ? { skills } : {}
    }
  };
}
async function buildCliCommand(bot, launch, options = {}) {
  const { home, metaDir } = resolveBotsPaths(options.homeOpts ?? bot.home);
  const { adapter } = await new AdapterRegistry(metaDir).load(launch.cli);
  const cwd = options.cwd ?? bot.dir;
  const settings = options.settings ?? resolveSettings(loadConfig(home), bot, bot.name, cwd);
  const repoContext = options.repoContext ?? null;
  const context = composeContext({ bot, cwd, repoContext, settings, homeOpts: home });
  if (options.team) {
    context.promptFiles.push(...options.team.promptFiles);
    for (const path2 of options.team.skillPaths) addUnique(context.skillPaths, path2);
  }
  const trust = resolveProjectTrust(adapter, cwd, settings.trust, settings.trustedRoots);
  const sessionRules = readSessionRules();
  const hasTaskEnvelope = Boolean(options.hasTaskEnvelope);
  const effectiveBot = { ...bot, inheritCwdContext: settings.context?.cwd ?? bot.inheritCwdContext };
  const sessionsDir = options.sessionsDir ?? bot.sessionsDir;
  const ephemeral = Boolean(options.ephemeral);
  const command = await adapter.build({
    hasTaskEnvelope,
    sessionRules,
    trust: trust.effective,
    team: options.team,
    bot: effectiveBot,
    launch,
    mode: options.mode ?? bot.mode,
    cwd,
    repoContext,
    sessionsDir,
    ephemeral,
    context,
    planSinglePromptFile: (promptOptions) => planSinglePromptFile(bot, context.promptFiles, home, { ...promptOptions, skillPaths: context.skillPaths }),
    renderComposedPrompt
  });
  if (!Array.isArray(command?.args) || !command.args.every((arg) => typeof arg === "string")) {
    throw new Error(`Adapter "${launch.cli}" must return args: string[].`);
  }
  const env = {};
  for (const [key, value] of Object.entries(command.env ?? {})) {
    if (typeof value !== "string" || value.includes("\0")) {
      throw new Error(`Adapter "${launch.cli}" returned an invalid environment value for ${key}.`);
    }
    env[key] = value;
  }
  checkEnv(env, `Adapter "${launch.cli}" env`);
  const composed = command.composedPrompt;
  const passesFile = (path2) => command.args.some((arg) => arg === path2 || arg.endsWith("=" + path2));
  const passesComposedDir = composed && basename5(composed.outputPath) === "AGENTS.md" && command.args.some((arg) => {
    const bundleDir = dirname9(composed.outputPath);
    return arg === bundleDir || arg.endsWith("=" + bundleDir);
  });
  const carriesRules = Boolean(command.rulesDelivered) || passesFile(SESSION_RULES_PATH) || command.args.some((arg) => arg.includes(sessionRules)) || composed?.sources.some((src) => src.path === SESSION_RULES_PATH) && (passesFile(composed.outputPath) || Boolean(passesComposedDir));
  if (!carriesRules && !hasTaskEnvelope) {
    throw new Error(`Adapter "${launch.cli}" must pass the session rules via prompt files or sessionRules for interactive launches. See the adapter guide.`);
  }
  const capabilities = new Set(adapter.capabilities);
  const degradationNotes = [];
  for (const missing of context.missingSkillPaths) {
    degradationNotes.push(`Skipped missing skill path: ${missing}`);
  }
  if (launch.provider && !capabilities.has("provider")) {
    degradationNotes.push(
      `Provider "${launch.provider}" is ignored: adapter "${launch.cli}" does not support provider selection.`
    );
  }
  if (launch.thinking && !capabilities.has("thinking")) {
    degradationNotes.push(
      `Thinking level "${launch.thinking}" is ignored: adapter "${launch.cli}" does not support thinking selection.`
    );
  }
  if ((Boolean(bot.tools?.length) || bot.excludeTools.length > 0) && !capabilities.has("tool-exclusions")) {
    degradationNotes.push(
      `Tool allow/exclude settings are ignored: adapter "${launch.cli}" does not support tool exclusions.`
    );
  }
  if (!effectiveBot.inheritCwdContext && !capabilities.has("cwd-context-control")) {
    degradationNotes.push(
      `Adapter "${launch.cli}" cannot disable native directory context discovery; target repository instructions may still load.`
    );
  }
  if (context.skillPaths.length > 0 && !capabilities.has("skills")) {
    degradationNotes.push(composed?.skills !== void 0 ? `Skills are provided in the composed prompt <available_skills> index; native CLI skill discovery remains enabled.` : `Adapter "${launch.cli}" does not inject native skills; native CLI skill discovery remains enabled.`);
  }
  if (ephemeral && !capabilities.has("ephemeral")) {
    degradationNotes.push(
      `Adapter "${launch.cli}" does not support --ephemeral; the session will use the CLI's default storage.`
    );
  }
  const isolatedSession = sessionsDir !== bot.sessionsDir;
  if (!ephemeral && isolatedSession && !capabilities.has("sessions")) {
    degradationNotes.push(
      `Adapter "${launch.cli}" does not support custom session directories; the session will use the CLI's default storage instead of ${sessionsDir}.`
    );
  }
  return {
    trust,
    cmd: launch.command ?? adapter.binary,
    args: [...command.args, ...launch.args ?? []],
    needsSessionDir: Boolean(command.sessionsDir && !ephemeral),
    sessionsDir: command.sessionsDir ?? null,
    composedPrompt: command.composedPrompt ?? null,
    inlinePromptFiles: (command.inlinePromptFiles ?? []).filter((file) => file.layer !== "session"),
    inlineSessionRules: carriesRules ? void 0 : sessionRules,
    notes: [...degradationNotes, ...command.notes ?? [], ...trust.warning ? [trust.warning] : []],
    env,
    context
  };
}

// src/core/launch-env.ts
import { spawnSync as spawnSync3 } from "node:child_process";
function launchEnvironment(source, parent) {
  let value = readJsoncFile(source.file);
  for (const key of source.path) {
    if (!value || typeof value !== "object" || !Object.hasOwn(value, key)) {
      throw new Error("Launch environment changed. Preview again.");
    }
    value = value[key];
  }
  checkEnv(value, "launch.env");
  return { ...parent, ...value, BOTS_LAUNCH_ENV: Object.keys(value).join(",") };
}
function parentEnvironment() {
  const env = { ...process.env };
  for (const key of (env.BOTS_LAUNCH_ENV ?? "").split(",")) {
    if (key) delete env[key];
  }
  delete env.BOTS_LAUNCH_ENV;
  return env;
}
function runWithEnvironment([spec, command, ...args]) {
  const env = launchEnvironment(JSON.parse(spec), parentEnvironment());
  const result = spawnSync3(command, args, { env, stdio: "inherit" });
  if (result.error) throw result.error;
  return result.status ?? 1;
}

// src/core/launchers.ts
import { createHash as createHash3 } from "node:crypto";
var WINDOWS_LAUNCHER_HELPER = "herdr-bots-launcher.ps1";
function sha256(data) {
  return createHash3("sha256").update(data).digest("hex");
}
function shellQuote(value) {
  if (/^[a-zA-Z0-9_./:=+-]+$/.test(value)) return value;
  return `'${value.replace(/'/g, "'\\''")}'`;
}
function launcherMarker(nodePath, cliPath) {
  return `HERDR_BOTS_ARGS_${sha256(`${nodePath}\0${cliPath}`).slice(0, 16)}`;
}
function shellLauncherPath(value, platform) {
  if (platform !== "win32") return value;
  const normalized = value.replace(/\\/g, "/");
  const drive = /^([A-Za-z]):\/(.*)$/.exec(normalized);
  return drive ? `/${drive[1].toLowerCase()}/${drive[2]}` : normalized;
}
function buildLauncherContent(nodePath, cliPath) {
  return `#!/bin/sh
exec ${shellQuote(nodePath)} ${shellQuote(cliPath)} "$@"
`;
}
function buildCmdLauncherInvocation(marker) {
  const powershell = `"%SystemRoot%\\System32\\WindowsPowerShell\\v1.0\\powershell.exe"`;
  const args = `-NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "%~dp0${WINDOWS_LAUNCHER_HELPER}" ${marker} %*`;
  return `${powershell} ${args}`;
}
function buildCmdLauncherContent(nodePath, cliPath) {
  const marker = launcherMarker(nodePath, cliPath);
  return `@echo off\r
setlocal DisableDelayedExpansion\r
${buildCmdLauncherInvocation(marker)}\r
exit /b %ERRORLEVEL%\r
`;
}
function buildCmdLauncherHelperContent(nodePath, cliPath) {
  const nodeEncoded = Buffer.from(nodePath, "utf8").toString("base64");
  const cliEncoded = Buffer.from(cliPath, "utf8").toString("base64");
  const lines = [
    "$ErrorActionPreference = 'Stop'",
    `$node = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${nodeEncoded}'))`,
    `$cli = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${cliEncoded}'))`,
    "$commandLine = [Environment]::CommandLine",
    "$match = [regex]::Match($commandLine, 'HERDR_BOTS_ARGS_[0-9a-f]{16}')",
    "if (-not $match.Success) { [Console]::Error.WriteLine('herdr-bots launcher: missing argument marker'); exit 1 }",
    "$rest = $commandLine.Substring($match.Index + $match.Length)",
    "if ($rest.StartsWith(' ')) { $rest = $rest.Substring(1) }",
    `$arguments = '"' + $cli + '"'`,
    "if ($rest.Length -gt 0) { $arguments = $arguments + ' ' + $rest }",
    "$startInfo = New-Object System.Diagnostics.ProcessStartInfo",
    "$startInfo.FileName = $node",
    "$startInfo.Arguments = $arguments",
    "$startInfo.WorkingDirectory = [Environment]::CurrentDirectory",
    "$startInfo.UseShellExecute = $false",
    "$startInfo.CreateNoWindow = $false",
    "try {",
    "  $process = [System.Diagnostics.Process]::Start($startInfo)",
    "  $process.WaitForExit()",
    "  exit $process.ExitCode",
    "} catch {",
    "  [Console]::Error.WriteLine('herdr-bots launcher: ' + $_.Exception.Message)",
    "  exit 1",
    "}"
  ];
  return `${lines.join("\r\n")}\r
`;
}
function launcherFiles(platform, nodePath, cliPath) {
  const files = [{
    name: "bots",
    content: buildLauncherContent(shellLauncherPath(nodePath, platform), shellLauncherPath(cliPath, platform))
  }];
  if (platform === "win32") {
    files.push({ name: "bots.cmd", content: buildCmdLauncherContent(nodePath, cliPath) });
    files.push({ name: WINDOWS_LAUNCHER_HELPER, content: buildCmdLauncherHelperContent(nodePath, cliPath) });
  }
  return files;
}

// src/core/runtime-cli.ts
import { createHash as createHash4 } from "node:crypto";
import { readFileSync as readFileSync12, realpathSync as realpathSync6, statSync as statSync9 } from "node:fs";
import { dirname as dirname10, isAbsolute as isAbsolute7, join as join10, relative as relative5, resolve as resolve12 } from "node:path";
function canonicalPath2(target2) {
  try {
    return realpathSync6(target2);
  } catch {
    return resolve12(target2);
  }
}
function isInsideDir3(target2, baseDir) {
  const rel = relative5(canonicalPath2(baseDir), canonicalPath2(target2));
  return rel === "" || !rel.startsWith("..") && !isAbsolute7(rel);
}
function findLinkedWorktreeRoot(entryPath) {
  let dir = dirname10(resolve12(entryPath));
  while (true) {
    const gitPath = join10(dir, ".git");
    let stats = null;
    try {
      stats = statSync9(gitPath);
    } catch {
      stats = null;
    }
    if (stats) {
      if (!stats.isFile()) return null;
      try {
        if (/^\s*gitdir:/m.test(readFileSync12(gitPath, "utf8"))) return dir;
      } catch {
      }
      return null;
    }
    const parent = dirname10(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}
function runtimeCliShimKey(nodePath, cliPath) {
  return createHash4("sha256").update(`${nodePath}\0${cliPath}`).digest("hex").slice(0, 12);
}
function runtimeCliBinDir(home, options = {}) {
  const rawEntry = options.entryPath ?? cliEntryPath();
  const nodePath = options.nodePath ?? process.execPath;
  const root2 = resolve12(home);
  const runtimeDir = join10(root2, HERDR_BOTS_DIR_NAME, "runtime");
  const normalDir = join10(runtimeDir, "bin");
  const worktreeRoot = findLinkedWorktreeRoot(rawEntry);
  if (!worktreeRoot || isInsideDir3(root2, worktreeRoot)) return normalDir;
  return join10(runtimeDir, "bin-alt", runtimeCliShimKey(nodePath, rawEntry));
}

// src/core/passthrough.ts
var MANAGED_LONG_FLAGS = /* @__PURE__ */ new Set([
  "--dangerously-skip-permissions",
  "--dangerously-bypass-approvals-and-sandbox",
  "--dangerously-bypass-hook-trust",
  "--yolo",
  "--full-auto",
  "--approve",
  "--no-approve",
  "--ask-for-approval",
  "--sandbox",
  "--mode",
  "--tools",
  "--exclude-tools",
  "--agent-dir",
  "--session-dir",
  "--no-session",
  "--no-daemon",
  "--cd",
  "--add-dir",
  "--config",
  "--settings",
  "--append-system-prompt",
  "--prompt",
  "--print",
  "--no-context-files",
  "--no-skills",
  "--skill",
  "--cli",
  "--provider",
  "--model",
  "--thinking",
  "--effort"
]);
var CONTINUATION_LONG_FLAGS = /* @__PURE__ */ new Set([
  "--continue",
  "--resume",
  "--conversation",
  "--session",
  "--session-id",
  "--fork"
]);
function managedShortFlag(cli, token) {
  if (token === "-na" || token.startsWith("-na=")) return "-na";
  if (token === "-c") {
    return cli === "pi" || cli === "agy" ? null : token;
  }
  if (/^-[acCmps]/.test(token)) return token.slice(0, 2);
  return null;
}
function isSessionContinuationArg(cli, token) {
  if (token.startsWith("--")) {
    return CONTINUATION_LONG_FLAGS.has(token.split("=", 1)[0]);
  }
  if ((cli === "pi" || cli === "agy") && token === "-c") return true;
  if (token === "-r" || token.startsWith("-r=")) return true;
  if (cli === "codex" && (token === "resume" || token === "fork")) return true;
  return false;
}
function validatePassthroughArgs(cli, args, options = {}) {
  for (const token of args) {
    if (token.includes("\0")) {
      throw new Error("Runtime CLI arguments after -- must not contain NUL bytes.");
    }
    if (token.startsWith("--")) {
      const flag = token.split("=", 1)[0];
      if (MANAGED_LONG_FLAGS.has(flag)) {
        throw new Error(`Managed argument "${flag}" cannot be passed after --; configure it through bots options or config.`);
      }
      continue;
    }
    if (token.startsWith("-") && token.length > 1) {
      const managed = managedShortFlag(cli, token);
      if (managed) {
        const reason = managed === "-c" && cli === "codex" ? " (codex uses -c for config)" : "";
        throw new Error(`Managed argument "${managed}"${reason} cannot be passed after --; configure it through bots options or config.`);
      }
    }
  }
  if (options.ephemeral) {
    const continuation = args.filter((token) => isSessionContinuationArg(cli, token));
    if (continuation.length > 0) {
      throw new Error(`--ephemeral cannot be combined with session continuation arguments after --: ${continuation.join(" ")}`);
    }
  }
}

// src/core/runner.ts
function shellQuote2(arg) {
  if (/^[a-zA-Z0-9_./:=+-]+$/.test(arg)) return arg;
  return `'${arg.replace(/'/g, "'\\''")}'`;
}
function formatCommand(cmd, args) {
  return [cmd, ...args].map(shellQuote2).join(" ");
}
function setupHome({
  homeDir,
  extendsConfig = null,
  migrate = false,
  ignoreRepos = false,
  withConsole = false,
  withCoordinator = false
} = {}) {
  const paths = resolveBotsPaths({ homeDir: homeDir ?? process.cwd() });
  const targetHome = paths.home;
  mkdirSync7(paths.botsDir, { recursive: true });
  mkdirSync7(paths.runtimeDir, { recursive: true });
  const requiredIgnoreLines = ["bin/", "runtime/", "bots.local/", "teams.local/", "*.local.*"];
  if (ignoreRepos) {
    requiredIgnoreLines.push("repos/");
  }
  let updatedGitignore = false;
  const existingIgnore = existsSync14(paths.gitignoreFile) ? readFileSync13(paths.gitignoreFile, "utf8") : "";
  const existingLines = new Set(existingIgnore.split(/\r?\n/).map((l2) => l2.trim()));
  const toAppend = requiredIgnoreLines.filter((line) => !existingLines.has(line));
  if (toAppend.length > 0) {
    const sep3 = existingIgnore.length === 0 || existingIgnore.endsWith("\n") ? "" : "\n";
    writeFileSync7(paths.gitignoreFile, `${existingIgnore}${sep3}${toAppend.join("\n")}
`, "utf8");
    updatedGitignore = true;
  }
  cpSync(join11(ASSETS_DIR, "schemas"), join11(paths.runtimeDir, "schemas"), { recursive: true });
  const createdLocalConfig = !existsSync14(paths.localConfigFile);
  if (createdLocalConfig) {
    const binding = extendsConfig ? `"extends": ${JSON.stringify(extendsConfig)}` : '"defaults": { "launch": { "cli": "pi" } }';
    const config = `{
  "$schema": "./runtime/schemas/config.schema.json",
  ${binding}
}
`;
    writeFileSync7(paths.localConfigFile, config, { flag: "wx", mode: 384 });
  }
  function scaffold(name) {
    if (existsSync14(join11(paths.botsDir, name))) return false;
    initBot(name, {
      homeOpts: targetHome,
      callerCwd: isPersonalWorkspace(targetHome) ? paths.metaDir : targetHome,
      template: name
    });
    return true;
  }
  const createdConsole = withConsole && scaffold("console");
  const createdCoordinator = withCoordinator && scaffold("coordinator");
  return {
    home: targetHome,
    metaDir: paths.metaDir,
    botsDir: paths.botsDir,
    gitignoreFile: paths.gitignoreFile,
    migratedInstructions: migrate ? migrateBotInstructions(paths) : [],
    localConfigFile: paths.localConfigFile,
    createdLocalConfig,
    ...withConsole ? { createdConsole } : {},
    createdCoordinator,
    updatedGitignore
  };
}
var HC_ID = /^t[1-9][0-9bcdfghjkmnpqrstvwxyz]*$/;
function hcTerminalName(generated, explicit) {
  const name = explicit ?? generated;
  if (/^[a-z0-9][a-z0-9._-]{0,31}$/.test(name) && !HC_ID.test(name)) return name;
  if (explicit !== void 0) {
    throw new Error(`Invalid hc --name ${JSON.stringify(name)}. Use 1-32 characters [a-z0-9._-], start with a letter or digit and avoid terminal IDs like t7.`);
  }
  const prefix = name.toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^[^a-z0-9]+/, "");
  const hash = createHash5("sha256").update(name).digest("hex").slice(0, 8);
  return `${prefix.slice(0, 23) || "bot"}-${hash}`;
}
function isChildAgentLaunch(env = process.env) {
  if (env.BOTS_CURRENT_BOT || env.BOTS_CURRENT_TEAM || env.BOTS_CURRENT_ROLE) return true;
  const terminalId = env.HC_TERMINAL_ID;
  if (!terminalId || terminalId.includes("/")) return false;
  const detail = hcGetTerminal(terminalId, { env, timeout: 2500 });
  const labels = isRecord(detail?.labels) ? detail.labels : {};
  return labels.kind === "agent";
}
function isTopLevelLaunch(env = process.env) {
  return !isChildAgentLaunch(env);
}
function buildAgentHcRunArgs(fields2, options) {
  const { bot, mode, team, cwd, childEnvVars, cliCommand } = fields2;
  const args = ["run", "--bg"];
  if (options.json) args.push("--json");
  if (options.name) args.push("--name", options.name);
  if (options.parentId) args.push("--parent", options.parentId, "--outlive-parent", "--no-notify");
  args.push(
    "--cwd",
    cwd,
    "--label",
    "kind=agent",
    "--label",
    `bot=${bot.name}`,
    "--label",
    `role=${bot.role}`,
    "--label",
    `mode=${mode}`,
    "--label",
    `spawn=${bot.spawn}`
  );
  if (team) args.push("--label", `team=${team.team}`, "--label", `run=${team.runId}`);
  if (fields2.scope) args.push("--label", `scope=${fields2.scope}`);
  if (fields2.owner) args.push("--label", `owner=${fields2.owner}`);
  if (fields2.watcher) args.push("--label", "delivery=pending");
  args.push("--");
  if (process.platform === "win32") {
    args.push(process.execPath, "-e", [
      "Object.assign(process.env, JSON.parse(process.argv[1]));",
      "const result = require('node:child_process').spawnSync(process.argv[2], process.argv.slice(3), {stdio:'inherit'});",
      "if (result.error) throw result.error;",
      "process.exitCode = result.status ?? 1;"
    ].join("\n"), "--", JSON.stringify(childEnvVars));
  } else {
    args.push("env", ...Object.entries(childEnvVars).map(([k3, v2]) => `${k3}=${v2}`));
  }
  if (fields2.launch.envSource) {
    const entry = join11(PACKAGE_ROOT, import.meta.url.endsWith(".mjs") ? "bots.mjs" : "dist/entry.js");
    args.push(process.execPath, entry, "--internal-launch-env", JSON.stringify(fields2.launch.envSource));
  }
  args.push(cliCommand.cmd, ...cliCommand.args);
  return args;
}
function insertParentFlags(args, boardId) {
  if (args.includes("--parent")) return args;
  const delimiterIndex = args.indexOf("--");
  const next = [...args];
  if (delimiterIndex === -1) next.push("--parent", boardId, "--outlive-parent", "--no-notify");
  else next.splice(delimiterIndex, 0, "--parent", boardId, "--outlive-parent", "--no-notify");
  return next;
}
async function buildLaunchPlan(rawBotRef, options = {}) {
  const callerCwd = options.callerCwd ?? process.cwd();
  const isTeam = options.team !== void 0 || options.role !== void 0;
  if (isTeam && rawBotRef) throw new Error("Choose either a bot reference or a team role.");
  const teamPaths = isTeam ? resolveBotsPaths(options.homeOpts) : void 0;
  const teamConfig = teamPaths && loadConfig(teamPaths.home);
  const team = teamPaths && teamConfig ? resolveMember(teamPaths, teamConfig, options.team, options.role) : void 0;
  const ref = parseBotRef(team?.bot ?? rawBotRef, {
    homeOpts: options.homeOpts,
    callerCwd: teamPaths?.home ?? callerCwd
  });
  const callerPaths = teamPaths ?? resolveBotsPaths(ref.callerHome);
  const botPaths = resolveBotsPaths(ref.targetHome);
  const bot = getBot(ref.botName, botPaths.home);
  if (options.mode !== void 0 && !["ro", "rw"].includes(options.mode)) throw new Error("Expected --mode ro or rw");
  if (team) {
    if (team.mode === "ro" && options.mode === "rw") throw new Error("Cannot widen a read-only role");
    bot.spawn = team.spawn.length ? "allowed" : "forbidden";
    bot.role = team.role;
  }
  const mode = options.mode ?? team?.mode ?? bot.mode;
  const cwd = options.cwd ? resolve13(options.cwd) : team ? callerCwd : bot.dir;
  let repoContext = resolveRepoContext({
    cwd,
    repo: options.repo ?? null,
    noRepo: Boolean(options.noRepo),
    homeOpts: callerPaths.home
  });
  if (repoContext && !repoContext.exists && ref.isExternalPeer) {
    const peerRepoContext = resolveRepoContext({
      cwd,
      repo: options.repo ?? null,
      noRepo: Boolean(options.noRepo),
      homeOpts: botPaths.home
    });
    if (peerRepoContext?.exists) {
      repoContext = peerRepoContext;
    }
  }
  const config = teamConfig ?? loadConfig(callerPaths.home);
  const settings = resolveSettings(config, bot, ref.raw, cwd, team);
  const env = options.env ?? process.env;
  const topLevel = isTopLevelLaunch(env);
  let boardEnabled;
  let boardReason;
  if (options.board === false) {
    boardEnabled = false;
    boardReason = "--no-board";
  } else if (options.board === true) {
    boardEnabled = true;
    boardReason = "--board";
  } else if (settings.board === false) {
    boardEnabled = false;
    boardReason = "config";
  } else if (settings.board === true) {
    boardEnabled = true;
    boardReason = "config";
  } else if (hcAvailable({ env })) {
    boardEnabled = true;
    boardReason = "default";
  } else {
    boardEnabled = false;
    boardReason = "hc-unavailable";
  }
  const herdrTab = boardEnabled && topLevel && detectHerdrTabId(env) !== null;
  const boardSettings = resolveBoardSettings({
    config,
    env,
    home: callerPaths.home,
    resolveHost: boardEnabled
  });
  const board = await boardPlanState({
    home: callerPaths.home,
    enabled: boardEnabled,
    sources: settings.sources.board ?? null,
    settings: boardSettings,
    topLevel,
    bg: Boolean(options.bg),
    reason: boardReason,
    herdrTab,
    env
  });
  const launch = resolveLaunch(config, {
    role: team,
    botRef: ref.raw,
    overrides: options,
    fallbackIndex: options.fallbackIndex
  });
  const passthrough = options.passthrough ?? [];
  validatePassthroughArgs(launch.cli, passthrough, { ephemeral: Boolean(options.ephemeral) });
  const sessionsDir = team ? join11(callerPaths.sessionsDir, "teams", team.team, team.runId, team.role) : ref.isExternalPeer ? join11(callerPaths.sessionsDir, `${(ref.peerLabel ?? "peer").replace(/[^a-zA-Z0-9_-]+/g, "_")}--${bot.name}`) : bot.sessionsDir;
  const hasTaskEnvelope = Boolean(options.bg && (options.brief || options.task));
  const cliCommand = await buildCliCommand(bot, launch, {
    hasTaskEnvelope,
    team,
    settings,
    mode,
    cwd,
    repoContext,
    sessionsDir,
    ephemeral: Boolean(options.ephemeral),
    homeOpts: callerPaths.home
  });
  if (passthrough.length > 0) cliCommand.args = [...cliCommand.args, ...passthrough];
  const runtimeBinDir = runtimeCliBinDir(callerPaths.home);
  const inheritedPath = (env.PATH ?? process.env.PATH ?? "").split(delimiter).filter(Boolean);
  const shimDirs = /* @__PURE__ */ new Set([runtimeBinDir, callerPaths.runtimeBinDir]);
  const childEnvVars = {
    ...cliCommand.env,
    PATH: [runtimeBinDir, ...inheritedPath.filter((p2) => !shimDirs.has(p2))].join(delimiter),
    HERDR_BOTS_HOME: callerPaths.home,
    ...board.enabled ? { BOTS_BOARD_URL: board.url ?? baseUrlFor(board.host, board.port, board.publicUrl) } : {},
    BOTS_CURRENT_BOT: ref.isExternalPeer && team && ref.peerLabel?.startsWith(".") ? `${ref.targetHome}:${bot.name}` : ref.isExternalPeer ? ref.raw : bot.name,
    ...team ? {
      BOTS_CURRENT_TEAM: team.team,
      BOTS_CURRENT_ROLE: team.role,
      BOTS_TEAM_DIR: team.dir,
      BOTS_TEAM_RUN_ID: team.runId,
      BOTS_TEAM_SPAWN: team.spawn.join(",")
    } : {},
    ...repoContext ? { BOTS_CURRENT_REPO: repoContext.repoRoot } : {}
  };
  const generatedName = team ? `${team.role}-${team.runId.slice(0, 8)}` : options.scope ? `${bot.name}-${options.scope}` : `bot-${bot.name}`;
  const terminalName = hcTerminalName(generatedName, options.name);
  let taskEnvelope = null;
  let watcher;
  const blockedTimeout = options.blockedTimeout ?? 300;
  if (options.blockedTimeout !== void 0 && !options.asyncDelivery) throw new Error("--blocked-timeout requires --async.");
  if (!Number.isInteger(blockedTimeout) || blockedTimeout < 1 || blockedTimeout > 86400) {
    throw new Error("--blocked-timeout must be an integer from 1 to 86400 seconds.");
  }
  if (options.watch?.length && !options.asyncDelivery) throw new Error("--watch requires --async.");
  if (options.asyncDelivery && (!options.bg || !(options.brief || options.task))) {
    throw new Error("--async requires --bg and --brief or --task.");
  }
  const owner = options.owner ?? env.HC_TERMINAL_ID;
  if (options.bg) {
    if (options.asyncDelivery) {
      const files = [...new Set((options.watch ?? []).map((file) => resolve13(callerCwd, file)))];
      for (const file of files) {
        if (existsSync14(file)) throw new Error(`Watch file already exists: ${file}. Use a fresh handoff path.`);
        if (!statSync10(dirname11(file), { throwIfNoEntry: false })?.isDirectory()) {
          throw new Error(`Missing watch directory: ${dirname11(file)}`);
        }
      }
      const labels = ["kind=watcher"];
      if (owner) labels.push(`owner=${owner}`);
      if (options.scope) labels.push(`scope=${options.scope}`);
      if (team) labels.push(`team=${team.team}`, `run=${team.runId}`);
      const notifyOnFailure = !files.length && owner === env.HC_TERMINAL_ID ? owner : void 0;
      watcher = { name: `watch-${randomUUID4().slice(0, 12)}`, blockedTimeout, files, labels, notifyOnFailure, owner, scope: options.scope };
    }
    if (hasTaskEnvelope) {
      const parts = [];
      if (options.scope) parts.push(`scope=${options.scope}`);
      if (cliCommand.inlineSessionRules) {
        parts.push(`Session rules: ${cliCommand.inlineSessionRules.replace(/\s+/g, " ")}`);
      }
      for (const pf of cliCommand.inlinePromptFiles) {
        const key = pf.layer === "bot" ? "persona" : pf.layer === "repo" ? "repo_memory" : pf.layer === "bot-memory" ? "bot_memory" : pf.layer;
        parts.push(`${key}=${pf.path}`);
      }
      parts.push(options.task || `Run ${bot.name} task`);
      if (options.brief) {
        parts.push(`ref=${resolve13(options.brief)}`);
      }
      if (owner) {
        parts.push(`reply="hc send ${owner}"`);
      }
      taskEnvelope = `[TASK] ${parts.join(" | ")}`;
    }
  }
  const plan = {
    home: callerPaths.home,
    team,
    config: settings,
    botHome: botPaths.home,
    peerLabel: ref.peerLabel,
    isExternalPeer: ref.isExternalPeer,
    bot,
    launch,
    mode,
    cwd,
    repoContext,
    childEnvVars,
    bg: Boolean(options.bg),
    terminalName,
    cliCommand,
    hcCommand: null,
    taskEnvelope,
    watcher,
    board,
    topLevel,
    boardMount: board.enabled && topLevel && board.mount === "board",
    ...options.scope ? { scope: options.scope } : {},
    ...owner ? { owner } : {}
  };
  if (options.bg) {
    const existingBoardId = board.enabled && topLevel && board.mount === "board" ? board.hcTerminal ?? null : null;
    const tabParentId = board.enabled && topLevel && board.mount === "agent" ? board.parent ?? null : null;
    plan.hcCommand = {
      cmd: "hc",
      args: buildAgentHcRunArgs(plan, {
        name: terminalName,
        json: Boolean(options.asyncDelivery),
        parentId: existingBoardId ?? tabParentId
      })
    };
  }
  return plan;
}
function materializeComposedPrompt(composed) {
  const bundleDir = dirname11(composed.outputPath);
  mkdirSync7(bundleDir, { recursive: true });
  writeFileSync7(composed.outputPath, renderComposedPrompt(composed), "utf8");
  if (basename6(composed.outputPath) === "AGENTS.md") {
    rmSync5(join11(bundleDir, "resources"), { recursive: true, force: true });
  }
  for (const copy of composed.resourceCopies ?? []) {
    mkdirSync7(dirname11(copy.destination), { recursive: true });
    const temp = `${copy.destination}.${randomUUID4()}.tmp`;
    try {
      copyFileSync2(copy.source, temp);
      if (process.platform !== "win32") {
        chmodSync2(temp, statSync10(copy.source).mode & 511 | 384);
      }
      rmSync5(copy.destination, { force: true });
      renameSync3(temp, copy.destination);
    } finally {
      rmSync5(temp, { force: true });
    }
  }
}
function runChecked(cmd, args, opts = {}) {
  const res = spawnSync4(cmd, args, { stdio: "inherit", ...opts });
  if (res.error) {
    throw new Error(`Failed to execute "${cmd}": ${res.error.message}`);
  }
  if (typeof res.status === "number" && res.status !== 0) {
    throw new Error(`Command exited with code ${res.status}: ${formatCommand(cmd, args)}`);
  }
}
function materializeRuntimeCli(binDir, options = {}) {
  const platform = options.platform ?? process.platform;
  const nodePath = options.nodePath ?? process.execPath;
  const entry = options.entryPath ?? realpathSync7(process.argv[1]);
  const generated = launcherFiles(platform, nodePath, entry);
  const files = platform === "win32" ? [...generated].sort((a, b3) => Number(b3.name === WINDOWS_LAUNCHER_HELPER) - Number(a.name === WINDOWS_LAUNCHER_HELPER)) : generated;
  mkdirSync7(binDir, { recursive: true });
  const written = [];
  for (const file of files) {
    const dest = join11(binDir, file.name);
    const temp = `${dest}.${randomUUID4()}.tmp`;
    try {
      writeFileSync7(temp, file.content, { mode: 493, flag: "wx" });
      renameSync3(temp, dest);
    } finally {
      rmSync5(temp, { force: true });
    }
    written.push(dest);
  }
  return written;
}
function launchSummary(plan) {
  const { cli, provider, model, thinking } = plan.launch;
  return {
    bot: plan.team?.bot ?? plan.childEnvVars.BOTS_CURRENT_BOT,
    role: plan.bot.role,
    mode: plan.mode,
    cwd: plan.cwd,
    trust: plan.cliCommand.trust.effective,
    launch: { cli, provider, model, thinking },
    board: plan.board
  };
}
function refreshHcBackgroundEnv(args, childEnvVars) {
  const next = [...args];
  const delimiterIndex = next.indexOf("--");
  if (delimiterIndex === -1) return next;
  if (next[delimiterIndex + 1] === "env") {
    const start = delimiterIndex + 2;
    let end = start;
    while (end < next.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(next[end])) end++;
    const entries = Object.entries(childEnvVars).map(([key, value]) => `${key}=${value}`);
    next.splice(start, end - start, ...entries);
  } else if (process.platform === "win32") {
    const payloadMarker = next.indexOf("--", delimiterIndex + 1);
    if (payloadMarker !== -1 && payloadMarker + 1 < next.length) {
      next[payloadMarker + 1] = JSON.stringify(childEnvVars);
    }
  }
  return next;
}
function parseHcRunAddress(stdout) {
  const lines = stdout.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const candidates = [...lines.reverse(), stdout];
  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate);
      if (isRecord(parsed) && typeof parsed.address === "string" && parsed.address) return parsed.address;
      if (isRecord(parsed) && typeof parsed.id === "string" && parsed.id) return parsed.id;
    } catch {
    }
  }
  return null;
}
function terminalExitCode(detail) {
  if (!detail) return null;
  const raw = detail.exit_code ?? detail.exitCode;
  return typeof raw === "number" ? raw : null;
}
function readHcTerminalText(id, env) {
  const res = hcRun(["read", id, "--lines", "200"], { env, timeout: 8e3 });
  const raw = res.stdout ?? "";
  if (res.error || res.status !== 0) return `${raw}${res.stderr ?? ""}`.trim();
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed.text === "string") return parsed.text;
  } catch {
  }
  return raw;
}
function writeTerminalReadOutput(id, childEnv) {
  const output = readHcTerminalText(id, childEnv);
  if (output) process.stdout.write(output.endsWith("\n") ? output : `${output}
`);
}
function acquireForegroundBoardLease(plan) {
  if (!plan.board.enabled || !plan.board.hostHome) return null;
  const sessionId = randomUUID4();
  acquireBoardSessionSync(plan.board.hostHome, {
    sessionId,
    pid: process.pid,
    home: plan.home,
    bot: plan.bot.name
  });
  return sessionId;
}
function releaseForegroundBoardLease(plan, sessionId) {
  if (!sessionId || !plan.board.hostHome) return;
  releaseBoardSessionSync(plan.board.hostHome, sessionId);
}
function acquireManagedBoardLease(plan, terminalRef, env, detail) {
  if (!plan.board.enabled || !plan.board.hostHome) return;
  const raw = detail === void 0 ? hcGetTerminal(terminalRef, { env, timeout: 4e3 }) : detail;
  const hcTerminal = typeof raw?.address === "string" && raw.address ? raw.address : terminalRef;
  const pid = typeof raw?.pid === "number" && Number.isInteger(raw.pid) && raw.pid > 0 ? raw.pid : void 0;
  acquireBoardSessionSync(plan.board.hostHome, {
    sessionId: randomUUID4(),
    ...pid !== void 0 ? { pid } : {},
    hcTerminal,
    home: plan.home,
    bot: plan.bot.name
  });
}
function executeForegroundAttach(plan, childEnv) {
  const boardId = plan.board.hcTerminal;
  if (!boardId) throw new Error("Board terminal ID is unavailable for foreground attach.");
  const args = buildAgentHcRunArgs(plan, { name: plan.terminalName, json: true, parentId: boardId });
  const launch = spawnSync4("hc", args, { env: childEnv, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
  if (launch.error) throw launch.error;
  if (launch.status !== 0) {
    throw new Error(`Failed to launch ${plan.terminalName}. Check hc ls before retrying.`);
  }
  const id = parseHcRunAddress(launch.stdout ?? "");
  if (!id) throw new Error(`Missing hc terminal ID for ${plan.terminalName}`);
  const before = hcGetTerminal(id, { env: childEnv, timeout: 4e3 });
  acquireManagedBoardLease(plan, id, childEnv, before);
  if (!before || before.state !== "live") {
    writeTerminalReadOutput(id, childEnv);
    return terminalExitCode(before) ?? 1;
  }
  const attached = spawnSync4("hc", ["attach", "--history", "200", id], { env: childEnv, stdio: "inherit" });
  if (attached.error) throw attached.error;
  const attachStatus = typeof attached.status === "number" ? attached.status : 1;
  const after = hcGetTerminal(id, { env: childEnv, timeout: 4e3 });
  if (after && after.state === "live") {
    if (attachStatus !== 0) return attachStatus;
    process.stdout.write(`Detached from ${plan.bot.name} (${id}). Reattach with: hc attach ${id}
`);
    return 0;
  }
  writeTerminalReadOutput(id, childEnv);
  const exitCode = terminalExitCode(after);
  if (exitCode !== null) return exitCode;
  if (attachStatus !== 0) return attachStatus;
  return after ? 0 : 1;
}
function executeLaunchPlan(plan, jsonReceipt = false, runtime = {}) {
  const runtimeEnv = runtime.env ?? process.env;
  if (jsonReceipt && !plan.watcher) throw new Error("A JSON launch receipt requires --bg --async with --task or --brief.");
  if (process.env.BOTS_CURRENT_TEAM && (!plan.team || plan.team.runId !== process.env.BOTS_TEAM_RUN_ID)) {
    throw new Error("Team sessions may only dispatch allowed members with bots run --role <role>.");
  }
  if (plan.cliCommand.trust.warning) console.error(`Warning: ${plan.cliCommand.trust.warning}`);
  if (plan.board.enabled) {
    const running = ensureBoardRunningSync({
      home: plan.home,
      settings: {
        host: plan.board.host,
        port: plan.board.port,
        publicUrl: plan.board.publicUrl
      },
      env: runtimeEnv,
      autoManaged: true
    });
    const boardTerminal = running.hcTerminal ?? plan.board.hcTerminal ?? null;
    const keepAgentMount = !plan.topLevel || plan.board.mount === "agent";
    const mount = keepAgentMount ? plan.board.mount ?? (plan.topLevel ? null : "agent") : boardTerminal ? "board" : null;
    const parent = mount === "board" ? boardTerminal : mount === "agent" ? plan.board.parent ?? process.env.HC_TERMINAL_ID ?? null : null;
    plan.board = {
      ...plan.board,
      action: "reuse",
      running: true,
      url: running.url,
      hostHome: running.hostHome,
      host: running.host,
      port: running.port,
      publicUrl: running.publicUrl,
      pid: running.pid ?? void 0,
      hcTerminal: boardTerminal,
      source: running.source ?? plan.board.source,
      mount,
      parent
    };
    if (running.url) plan.childEnvVars.BOTS_BOARD_URL = running.url;
    if (plan.hcCommand) {
      if (plan.boardMount && boardTerminal) plan.hcCommand.args = insertParentFlags(plan.hcCommand.args, boardTerminal);
      plan.hcCommand.args = refreshHcBackgroundEnv(plan.hcCommand.args, plan.childEnvVars);
    }
  }
  materializeRuntimeCli(runtimeCliBinDir(plan.home));
  if (plan.cliCommand.needsSessionDir && plan.cliCommand.sessionsDir) {
    mkdirSync7(plan.cliCommand.sessionsDir, { recursive: true });
  }
  if (plan.cliCommand.composedPrompt) {
    materializeComposedPrompt(plan.cliCommand.composedPrompt);
  }
  const childEnv = {
    ...parentEnvironment(),
    ...plan.childEnvVars
  };
  if (!plan.bg) {
    const interactive = runtime.isTTY ?? (Boolean(process.stdin.isTTY) && Boolean(process.stdout.isTTY));
    if (plan.topLevel && plan.board.enabled && plan.board.mount === "board" && plan.board.hcTerminal && interactive && hcAvailable({ env: childEnv })) {
      return executeForegroundAttach(plan, childEnv);
    }
    let link = null;
    const linkPlan = plan.topLevel && plan.board.enabled ? plan.board.link ?? null : null;
    if (linkPlan && plan.board.hostHome && plan.board.running && plan.board.url && hcAvailable({ env: childEnv })) {
      link = spawnBoardLinkTerminal({
        tabId: linkPlan.parent,
        home: plan.home,
        hostHome: plan.board.hostHome,
        boardUrl: plan.board.url,
        bot: plan.bot.name,
        sessionId: randomUUID4(),
        env: childEnv
      });
    }
    const leaseId = link ? null : acquireForegroundBoardLease(plan);
    try {
      const res = spawnSync4(plan.cliCommand.cmd, plan.cliCommand.args, {
        cwd: plan.cwd,
        env: plan.launch.envSource ? launchEnvironment(plan.launch.envSource, childEnv) : childEnv,
        stdio: "inherit"
      });
      if (res.error) {
        throw new Error(`Failed to launch "${plan.cliCommand.cmd}": ${res.error.message}`);
      }
      return res.status ?? 0;
    } finally {
      if (link) terminateBoardLinkTerminal(link, { env: childEnv });
      else releaseForegroundBoardLease(plan, leaseId);
    }
  }
  if (plan.hcCommand && plan.watcher && plan.taskEnvelope) {
    const launch = spawnSync4("hc", plan.hcCommand.args, { env: childEnv, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
    if (launch.error) throw launch.error;
    if (launch.status !== 0) throw new Error(`Failed to launch ${plan.terminalName}. Check hc ls before retrying.`);
    const target2 = JSON.parse(launch.stdout).address;
    if (typeof target2 !== "string" || !target2) throw new Error(`Missing hc terminal ID for ${plan.terminalName}`);
    acquireManagedBoardLease(plan, target2, childEnv);
    const { name, labels, files, notifyOnFailure, blockedTimeout } = plan.watcher;
    const result = spawnSync4("hc", [
      "run",
      "--bg",
      "--json",
      "--name",
      name,
      ...notifyOnFailure ? ["--no-notify"] : [],
      ...[...labels, `target=${target2}`].flatMap((label) => ["--label", label]),
      "--",
      process.execPath,
      join11(ASSETS_DIR, "dispatch-watcher.mjs"),
      target2,
      plan.taskEnvelope,
      notifyOnFailure ?? "-",
      `--blocked-timeout=${blockedTimeout}`,
      ...files
    ], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
    if (result.error || result.status !== 0) {
      throw new Error(`Started ${target2}, watcher launch failed. Inspect hc get ${target2} and hc ls before retrying.`);
    }
    const watcher = JSON.parse(result.stdout).address;
    if (typeof watcher !== "string" || !watcher) {
      throw new Error(`Started ${target2}, missing watcher ID. Inspect hc get ${target2} and hc ls before retrying.`);
    }
    const receipt = { target: target2, watcher, delivery: "pending", files };
    console.log(JSON.stringify(jsonReceipt ? {
      ...receipt,
      ...launchSummary(plan),
      team: plan.team?.team ?? null,
      runId: plan.team?.runId ?? null,
      scope: plan.watcher.scope || null,
      owner: plan.watcher.owner || null,
      queuedAt: (/* @__PURE__ */ new Date()).toISOString()
    } : receipt));
    return 0;
  }
  if (plan.hcCommand) {
    runChecked(plan.hcCommand.cmd, plan.hcCommand.args, { env: childEnv });
    acquireManagedBoardLease(plan, plan.terminalName, childEnv);
  }
  if (plan.taskEnvelope) {
    runChecked("hc", ["wait", plan.terminalName]);
    runChecked("hc", ["send", plan.terminalName, plan.taskEnvelope]);
  }
  return 0;
}
function initBot(name, options = {}) {
  validateBotName(name);
  const paths = resolveBotsPaths(options.homeOpts);
  if (!options.local) {
    const callerCwd = options.callerCwd ?? process.cwd();
    assertCanWriteTracked(callerCwd, paths.home, `creating shared bot "${name}"`);
  }
  const baseDir = options.local ? paths.localBotsDir : paths.botsDir;
  const botDir = join11(baseDir, name);
  if (existsSync14(botDir)) {
    throw new Error(`Bot directory already exists: ${botDir}`);
  }
  if (options.template) {
    const templateDir = join11(paths.templatesDir, options.template);
    if (!existsSync14(templateDir)) {
      throw new Error(
        `Unknown bot template "${options.template}" (looked in ${paths.templatesDir}). Available templates: console, coordinator`
      );
    }
    mkdirSync7(join11(botDir, "skills"), { recursive: true });
    cpSync(templateDir, botDir, { recursive: true });
    return { name, dir: botDir, local: Boolean(options.local), template: options.template };
  }
  const mode = options.mode ?? "rw";
  const spawn5 = options.spawn ?? "forbidden";
  const description = options.description ?? `${name} bot`;
  mkdirSync7(join11(botDir, "skills"), { recursive: true });
  const configContent = `{
  "$schema": "../../runtime/schemas/bot.schema.json",
  "description": ${JSON.stringify(description)},
  "mode": ${JSON.stringify(mode)},
  "spawn": ${JSON.stringify(spawn5)},
  "inheritCwdContext": true,
  // Extra shared skill paths (relative to this bot directory or absolute)
  "skills": []
}
`;
  const agentsContent = `# ${name}

${description}.

## Boundaries

- Operate within the assigned working directory and mode (\`${mode}\`).
- When durable repository or role lessons emerge, record them with \`bots\` (run \`bots --skill\` for syntax).
`;
  writeFileSync7(join11(botDir, "bot.jsonc"), configContent, "utf8");
  writeFileSync7(join11(botDir, "AGENTS.md"), agentsContent, "utf8");
  return { name, dir: botDir, local: Boolean(options.local), template: null };
}
function commandExists(cmd) {
  const res = spawnSync4(process.platform === "win32" ? "where.exe" : "which", [cmd], { encoding: "utf8" });
  return res.status === 0 ? res.stdout.trim() : null;
}
async function runDoctor(homeOpts) {
  const paths = resolveBotsPaths(homeOpts);
  const checks = [];
  checks.push({
    name: "home",
    ok: existsSync14(paths.metaDir),
    detail: `${paths.home} (resolved by: ${paths.resolvedBy})`
  });
  checks.push({
    name: "gitignore",
    ok: existsSync14(paths.gitignoreFile),
    detail: existsSync14(paths.gitignoreFile) ? paths.gitignoreFile : `missing ${paths.gitignoreFile} (run "bots setup")`
  });
  try {
    readSessionRules();
    checks.push({ name: "session-rules", ok: true, detail: SESSION_RULES_PATH });
  } catch (error) {
    checks.push({ name: "session-rules", ok: false, detail: String(error) });
  }
  const hcPath = commandExists("hc");
  checks.push({
    name: "hc",
    ok: Boolean(hcPath),
    detail: hcPath ?? "not found in PATH"
  });
  checks.push({
    name: "bots-cli-skill",
    ok: existsSync14(join11(paths.botsCliSkillDir, "SKILL.md")),
    detail: paths.botsCliSkillDir
  });
  let configured = /* @__PURE__ */ new Map();
  try {
    const config = loadConfig(homeOpts);
    configured = configuredCommands(config);
    for (const root2 of trustedRoots(config).paths) {
      const canonical = canonicalDirectory(root2);
      checks.push({ name: "trustedRoot", ok: !!canonical, detail: canonical ?? `Not an accessible directory: ${root2}` });
    }
    checks.push({
      name: "config",
      ok: config.layers.length > 0,
      detail: config.layers.length ? config.layers.map((layer) => layer.file).join(" -> ") : `missing ${config.file} (run "bots setup")`
    });
    checks.push({
      name: "launch",
      ok: configured.size > 0,
      detail: `default: ${config.launches.get("defaults")?.cli ?? "none"}, ${config.launches.size} launch settings`
    });
    try {
      const board = resolveBoardSettings({ config, env: process.env });
      checks.push({
        name: "board",
        ok: true,
        detail: `${board.host}:${board.port}${board.publicUrl ? ` (${board.publicUrl})` : ""}`
      });
    } catch (err) {
      checks.push({
        name: "board",
        ok: false,
        detail: err instanceof Error ? err.message : String(err)
      });
    }
  } catch (err) {
    checks.push({ name: "config", ok: false, detail: err instanceof Error ? err.message : String(err) });
  }
  const registry = new AdapterRegistry(paths.metaDir);
  for (const cli of /* @__PURE__ */ new Set([...registry.names, ...configured.keys()])) {
    const name = `cli:${cli}`;
    try {
      const { adapter, source } = await registry.load(cli);
      const required = configured.has(cli);
      if (required) {
        checks.push({
          name: `trust:${cli}`,
          ok: true,
          detail: {
            full: "Per-launch project trust (always, never)",
            grant: "Per-launch project trust (always only). Cannot enforce trust=never.",
            native: "Native trust only. Automatic trust may prompt, trust=never is unsupported."
          }[projectTrustSupport(adapter)]
        });
      }
      for (const override of configured.get(cli) ?? [void 0]) {
        const binary = override ?? adapter.binary;
        const found = adapter.probe ? await adapter.probe(binary) : commandExists(binary);
        checks.push({
          name,
          ok: Boolean(found) || !required,
          detail: `${source} (${binary}): ${found || (required ? "not found" : "not installed, unused")}`
        });
      }
    } catch (err) {
      checks.push({ name, ok: false, detail: err instanceof Error ? err.message : String(err) });
    }
  }
  const bots = listBots(homeOpts);
  for (const bot of bots) {
    const legacy = join11(bot.dir, "memory.local.md");
    if (existsSync14(legacy)) {
      checks.push({ name: `instructions:${bot.name}`, ok: true, detail: bot.memoryFile === legacy ? "Using memory.local.md. Run bots setup --migrate to rename it." : "AGENTS.local.md takes precedence. Check memory.local.md for any remaining notes." });
    }
    const missingSkills = bot.skillPaths.filter((p2) => !existsSync14(p2));
    checks.push({
      name: `bot:${bot.name}`,
      ok: missingSkills.length === 0,
      detail: missingSkills.length === 0 ? `${bot.source} (${bot.mode})` : `missing skills: ${missingSkills.join(", ")}`
    });
  }
  for (const name of teamNames(paths)) {
    try {
      const team = loadTeam(paths, name);
      checks.push({ name: `team:${name}`, ok: true, detail: `${team.source}, leader=${team.leader}, ${Object.keys(team.roles).length} roles` });
    } catch (err) {
      checks.push({ name: `team:${name}`, ok: false, detail: err instanceof Error ? err.message : String(err) });
    }
  }
  try {
    const peers = loadPeers(homeOpts);
    for (const [alias, target2] of Object.entries(peers)) {
      const hasMeta = existsSync14(join11(target2, ".herdr-bots"));
      checks.push({
        name: `peer:${alias}`,
        ok: hasMeta,
        detail: hasMeta ? target2 : `${target2} (missing .herdr-bots/)`
      });
    }
  } catch (err) {
    checks.push({ name: "peers", ok: false, detail: err instanceof Error ? err.message : String(err) });
  }
  const repoDocs = listRepoDocs(homeOpts);
  checks.push({
    name: "repos",
    ok: true,
    detail: `${repoDocs.length} repo memory entries`
  });
  return {
    ok: checks.every((c) => c.ok),
    packageRoot: paths.packageRoot,
    home: paths.home,
    homeResolvedBy: paths.resolvedBy,
    checks
  };
}

// src/commands/doctor.ts
function registerDoctorCommand(program2) {
  program2.command("doctor").description("Verify .herdr-bots/, hc, launch settings, CLIs, bots, peers, and repos").option("--home <dir>", "Explicit workspace directory").option("-g, --global", "Use the personal workspace ~/.herdr-bots/").option("--json", "Output JSON", false).action(async (opts) => {
    const report = await runDoctor(workspaceHomeOpts(opts));
    if (opts.json) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(`${import_picocolors4.default.dim("herdr-bots package:")} ${report.packageRoot}`);
      console.log(`${import_picocolors4.default.dim("bots home:")}          ${report.home} (${report.homeResolvedBy})`);
      for (const check of report.checks) {
        const badge = check.ok ? import_picocolors4.default.green("[OK]") : import_picocolors4.default.red("[FAIL]");
        console.log(`  ${badge} ${check.name}: ${check.detail}`);
      }
    }
    if (!report.ok) {
      process.exitCode = 1;
    }
  });
}

// src/commands/inbox.ts
import { existsSync as existsSync15, readFileSync as readFileSync14 } from "node:fs";
import { resolve as resolve14 } from "node:path";
function printItemSummary(item) {
  console.log(`${item.id}  ${item.status}/${item.delivery?.status ?? "pending"}  ${item.scope ?? "-"}  ${item.title}`);
}
function printItem(item) {
  console.log(`id:        ${item.id}`);
  console.log(`title:     ${item.title}`);
  console.log(`status:    ${item.status}`);
  console.log(`delivery:  ${item.delivery?.status ?? "pending"}${item.delivery?.target ? ` -> ${item.delivery.target}` : ""}${item.delivery?.error ? ` (${item.delivery.error})` : ""}`);
  console.log(`scope:     ${item.scope ?? "-"}`);
  console.log(`replyTo:   ${item.replyTo ?? "-"}`);
  console.log(`home:      ${item.home}`);
  console.log(`createdAt: ${item.createdAt}`);
  if (item.summary) console.log(`summary:   ${item.summary}`);
  if (item.fields.length) {
    console.log("fields:");
    for (const field of item.fields) {
      const options = field.options?.length ? ` [${field.options.join(", ")}]` : "";
      const required = field.required ? " *" : "";
      const defaultValue = field.defaultValue !== void 0 ? ` default=${formatAnswerValue(field.defaultValue)}` : "";
      console.log(`  - ${field.name}: ${field.type} "${field.label}"${options}${required}${defaultValue}`);
    }
  }
  if (item.files.length) {
    console.log("files:");
    for (const file of item.files) console.log(`  - ${file}`);
  }
  if (item.answers) {
    console.log("answers:");
    for (const field of item.fields) {
      if (Object.hasOwn(item.answers, field.name)) {
        console.log(`  ${field.name}: ${formatAnswerValue(item.answers[field.name])}`);
      }
    }
  }
}
function parseAnswersJson(raw, cwd) {
  const trimmed = raw.trim();
  let text = trimmed;
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) {
    const file = resolve14(cwd, trimmed);
    if (existsSync15(file)) text = readFileSync14(file, "utf8");
  }
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`Invalid --answers-json: ${error instanceof Error ? error.message : String(error)}`);
  }
}
function registerInboxCommand(program2) {
  const inbox = program2.command("inbox").description("List, inspect and answer board items from the CLI");
  addWorkspaceOption(inbox.command("ls").description("List board items").option("--status <status>", "Filter by item status: open, answered or all", "all").option("--json", "Output JSON", false)).action((opts) => {
    const status = String(opts.status ?? "all");
    if (!["open", "answered", "all"].includes(status)) {
      throw new Error(`Invalid --status "${status}": use open, answered or all.`);
    }
    const paths = resolveBotsPaths(workspaceHomeOpts(opts));
    let items = listBoardItems(paths.home);
    if (status !== "all") items = items.filter((item) => item.status === status);
    if (opts.json) {
      console.log(JSON.stringify(items, null, 2));
      return;
    }
    if (items.length === 0) {
      console.log("No board items.");
      return;
    }
    for (const item of items) printItemSummary(item);
  });
  addWorkspaceOption(inbox.command("show <id>").description("Show one board item").option("--json", "Output JSON", false)).action((id, opts) => {
    const paths = resolveBotsPaths(workspaceHomeOpts(opts));
    const item = readBoardItem(paths.home, id);
    if (opts.json) {
      console.log(JSON.stringify(item, null, 2));
      return;
    }
    printItem(item);
  });
  addWorkspaceOption(inbox.command("reply <id>").description("Save answers and deliver [BOARD_REPLY] to the card's reply terminal").option(
    "--answer <pair>",
    "Answer as field=value (repeatable)",
    (value, list) => [...list, value],
    []
  ).option("--answers-json <json>", "Complete answers as a JSON object (inline JSON or a file path)").option("--no-send", "Save answers without sending [BOARD_REPLY]").option("--json", "Output JSON", false)).action(async (id, opts) => {
    const paths = resolveBotsPaths(workspaceHomeOpts(opts));
    const home = paths.home;
    const item = readBoardItem(home, id);
    const pairs = opts.answer ?? [];
    const answersJson = typeof opts.answersJson === "string" ? opts.answersJson : null;
    if (answersJson && pairs.length) throw new Error("Choose either --answer or --answers-json.");
    if (!answersJson && !pairs.length) throw new Error("Provide --answer field=value or --answers-json <json>.");
    const answers = answersJson ? parseAnswersJson(answersJson, process.cwd()) : answersFromPairs(item.fields, pairs);
    let saved = saveBoardAnswers(home, id, answers, { noSend: opts.send === false });
    if (opts.send !== false) {
      saved = tryDeliverBoardItem(home, id);
      if (saved.delivery.status === "delivering") {
        const discovery = await discoverWorkspaceBoard(home);
        if (discovery.running && discovery.info) {
          await registerBoardWorkspace(discovery.info, home);
        } else {
          spawnDetachedDelivery(home, id);
        }
      }
    }
    if (opts.json) {
      console.log(JSON.stringify(saved, null, 2));
      return;
    }
    printItem(saved);
    if (saved.delivery.status === "delivering") {
      console.log("Delivery is queued until the reply terminal becomes idle.");
    }
  });
}

// src/commands/init.ts
var import_picocolors5 = __toESM(require_picocolors(), 1);
function registerInitCommand(program2) {
  program2.command("init <name>").description("Scaffold a new bot under .herdr-bots/bots/ (or bots.local/ with --local)").option("--home <dir>", "Explicit workspace directory").option("-g, --global", "Use the personal workspace ~/.herdr-bots/").option("--local", "Create in ignored bots.local/ instead of tracked bots/", false).option("--template <name>", "Initialize from a built-in template (console or coordinator)").option("--mode <mode>", "Default permission mode (ro|rw)", "rw").option("--spawn <policy>", "Subagent spawn policy (allowed|forbidden)", "forbidden").option("--description <text>", "Short bot description").action((name, opts) => {
    const created = initBot(name, {
      homeOpts: workspaceHomeOpts(opts),
      local: Boolean(opts.local),
      template: opts.template,
      mode: opts.mode,
      spawn: opts.spawn,
      description: opts.description,
      callerCwd: process.cwd()
    });
    const tplNote = created.template ? ` from template "${created.template}"` : "";
    console.log(
      `${import_picocolors5.default.green("Created")} ${created.local ? "local" : "shared"} bot "${created.name}"${tplNote} at ${created.dir}`
    );
  });
}

// src/commands/ls.ts
var import_picocolors6 = __toESM(require_picocolors(), 1);
function registerListCommands(program2) {
  addWorkspaceOption(program2.command("ls").alias("list").description("List bots in .herdr-bots/bots/ and bots.local/")).option("--json", "Output JSON", false).action((opts) => {
    const homeOpts = workspaceHomeOpts(opts);
    const bots = listBots(homeOpts);
    const config = loadConfig(homeOpts);
    const rows = bots.map((bot) => {
      let summary = "(unconfigured)";
      try {
        const launch = resolveLaunch(config, { botRef: bot.name });
        summary = [launch.cli, launch.provider, launch.model].filter(Boolean).join("/");
        if (launch.thinking) summary += ` (${launch.thinking})`;
      } catch (err) {
        summary = `error: ${err instanceof Error ? err.message.split("\n")[0] : String(err)}`;
      }
      return {
        name: bot.name,
        source: bot.source,
        mode: bot.mode,
        spawn: bot.spawn,
        launch: summary,
        description: bot.description,
        dir: bot.dir
      };
    });
    if (opts.json) {
      console.log(JSON.stringify(rows, null, 2));
      return;
    }
    if (rows.length === 0) {
      console.log("No bots found in .herdr-bots/bots/ or bots.local/. Create one with: bots init <name>");
      return;
    }
    const header = ["NAME", "SOURCE", "MODE", "LAUNCH", "DESCRIPTION"];
    const table = [
      header,
      ...rows.map((r2) => [r2.name, r2.source, r2.mode, r2.launch, r2.description])
    ];
    const widths = header.map((_3, col) => Math.max(...table.map((row) => row[col].length)));
    table.forEach((row, idx) => {
      const line = row.map((cell, col) => cell.padEnd(widths[col])).join("  ").trimEnd();
      console.log(idx === 0 ? import_picocolors6.default.bold(line) : line);
    });
  });
  addWorkspaceOption(program2.command("peers").description("List peer workspace aliases from peers.jsonc and config.local.jsonc peers")).option("--json", "Output JSON", false).action((opts) => {
    const peers = loadPeers(workspaceHomeOpts(opts));
    if (opts.json) {
      console.log(JSON.stringify(peers, null, 2));
      return;
    }
    const entries = Object.entries(peers);
    if (entries.length === 0) {
      console.log("No peer aliases configured in .herdr-bots/peers.jsonc or config.local.jsonc peers.");
      return;
    }
    for (const [alias, target2] of entries) {
      console.log(`${import_picocolors6.default.cyan(alias)} -> ${target2}`);
    }
  });
}

// src/commands/memory.ts
function resolveRef(rawRef, homeOpts) {
  const chosen = rawRef ?? process.env.BOTS_CURRENT_BOT;
  if (!chosen) {
    throw new Error("Missing <bot-ref> (or set $BOTS_CURRENT_BOT).");
  }
  return parseBotRef(chosen, {
    homeOpts,
    callerCwd: process.cwd()
  });
}
function registerMemoryCommand(program2) {
  const memory = program2.command("memory").description("Manage bot machine-local memory (<bot>/AGENTS.local.md)");
  memory.command("path [bot-ref]").description("Print the resolved bot local memory file path").option("--home <dir>", "Explicit workspace directory").option("-g, --global", "Use the personal workspace ~/.herdr-bots/").option("--file <relPath>", 'Relative "*.local.*" file inside bot dir').action((botRef, opts) => {
    const ref = resolveRef(botRef, workspaceHomeOpts(opts));
    const bot = getBot(ref.botName, ref.targetHome);
    console.log(resolveMemoryFile(bot, opts.file));
  });
  memory.command("read [bot-ref]").description("Read bot local memory").option("--home <dir>", "Explicit workspace directory").option("-g, --global", "Use the personal workspace ~/.herdr-bots/").option("--file <relPath>", 'Relative "*.local.*" file inside bot dir').action((botRef, opts) => {
    const ref = resolveRef(botRef, workspaceHomeOpts(opts));
    const result = readBotMemory(ref.botName, { file: opts.file, homeOpts: ref.targetHome });
    process.stdout.write(result.content);
    if (!result.content.endsWith("\n")) process.stdout.write("\n");
  });
  memory.command("write [bot-ref]").description("Write or append bot local memory").option("--home <dir>", "Explicit workspace directory").option("-g, --global", "Use the personal workspace ~/.herdr-bots/").option("--file <relPath>", 'Relative "*.local.*" file inside bot dir').option("--content <text>", "Content to write (otherwise read from stdin)").option("--append", "Append instead of overwriting", false).action((botRef, opts) => {
    const ref = resolveRef(botRef, workspaceHomeOpts(opts));
    const content = readContentInput(opts.content);
    const result = writeBotMemory(ref.botName, {
      file: opts.file,
      content,
      append: Boolean(opts.append),
      homeOpts: ref.targetHome
    });
    console.log(`${result.append ? "Appended" : "Wrote"} ${result.file}`);
  });
}

// src/commands/repo.ts
function registerRepoCommand(program2) {
  const repo = program2.command("repo").description("Manage cross-session target repository memory (.herdr-bots/repos/)");
  repo.command("ls").alias("list").description("List stored target repository memories").option("--home <dir>", "Explicit workspace directory").option("-g, --global", "Use the personal workspace ~/.herdr-bots/").option("--json", "Output JSON", false).action((opts) => {
    const items = listRepoDocs(workspaceHomeOpts(opts));
    if (opts.json) {
      console.log(JSON.stringify(items, null, 2));
      return;
    }
    if (items.length === 0) {
      console.log("No repo docs found in .herdr-bots/repos/.");
      return;
    }
    for (const item of items) {
      const parts = [item.hasAgents ? "AGENTS.md" : "no-AGENTS.md"];
      if (item.skills.length > 0) parts.push(`skills=[${item.skills.join(",")}]`);
      console.log(`${item.encoded}  ${parts.join("  ")}  ${item.dir}`);
    }
  });
  repo.command("path").description("Resolve the .herdr-bots/repos/<repo-path>/ directory for a target repo or worktree").option("--home <dir>", "Explicit workspace directory").option("-g, --global", "Use the personal workspace ~/.herdr-bots/").option("--cwd <dir>", "Target working directory (defaults to current cwd)").option("--repo <path>", "Explicit target repository path").option("--json", "Output JSON", false).action((opts) => {
    const ctx = resolveRepoContext({
      cwd: opts.cwd ?? process.cwd(),
      repo: opts.repo ?? null,
      homeOpts: workspaceHomeOpts(opts)
    });
    if (!ctx) {
      throw new Error(
        "Could not resolve a target repository. Pass --repo <path> or run from inside a target repository."
      );
    }
    console.log(opts.json ? JSON.stringify(ctx, null, 2) : ctx.dir);
  });
  repo.command("read").description("Read a file from .herdr-bots/repos/<repo-path>/").option("--home <dir>", "Explicit workspace directory").option("-g, --global", "Use the personal workspace ~/.herdr-bots/").option("--cwd <dir>", "Target working directory (defaults to current cwd)").option("--repo <path>", "Explicit target repository path").option("--file <relPath>", "Relative file path inside repo memory dir", "AGENTS.md").action((opts) => {
    const result = readRepoDoc({
      cwd: opts.cwd ?? process.cwd(),
      repo: opts.repo ?? null,
      file: opts.file,
      homeOpts: workspaceHomeOpts(opts)
    });
    process.stdout.write(result.content);
    if (!result.content.endsWith("\n")) process.stdout.write("\n");
  });
  repo.command("write").description("Write or append a file in .herdr-bots/repos/<repo-path>/").option("--home <dir>", "Explicit workspace directory").option("-g, --global", "Use the personal workspace ~/.herdr-bots/").option("--cwd <dir>", "Target working directory (defaults to current cwd)").option("--repo <path>", "Explicit target repository path").option("--file <relPath>", "Relative file path inside repo memory dir", "AGENTS.md").option("--content <text>", "Content to write (otherwise read from stdin)").option("--append", "Append instead of overwriting", false).action((opts) => {
    const content = readContentInput(opts.content);
    const result = writeRepoDoc({
      cwd: opts.cwd ?? process.cwd(),
      repo: opts.repo ?? null,
      file: opts.file,
      content,
      append: Boolean(opts.append),
      homeOpts: workspaceHomeOpts(opts)
    });
    console.log(`${result.append ? "Appended" : "Wrote"} ${result.file}`);
  });
}

// src/commands/run.ts
var import_picocolors7 = __toESM(require_picocolors(), 1);
function addCommonLaunchOptions(cmd, defaultCwdDesc) {
  return cmd.option("--home <dir>", "Explicit workspace directory").option("-g, --global", "Use the personal workspace ~/.herdr-bots/; run and resolve default to the caller cwd").option("--cwd <dir>", defaultCwdDesc).option("--repo <path>", "Explicit target repository path for repo memory injection").option("--no-repo", "Disable repo memory/skills injection").option("--bg", "Launch managed in background via hc run --bg", false).option("--async", "Deliver [TASK] via a background watcher (requires --bg and --brief or --task)").option("--blocked-timeout <seconds>", "Async startup grace period after a blocked prompt (default: 300)", Number).option(
    "--watch <file>",
    "Notify on the first new handoff file (repeatable, requires --async)",
    (file, files) => [...files, file],
    []
  ).option("--name <name>", "Exact hc name with --bg (1-32 [a-z0-9._-], alphanumeric start, avoid IDs like t7)").option("--scope <slug>", "Task scope label (with --bg)").option("--brief <file>", "Brief file path; waits until idle and sends [TASK] (with --bg)").option("--task <text>", "Task summary text for [TASK] envelope (with --bg)").option("--mode <mode>", "Override bot mode (ro|rw)").option("--launch <name>", "Use launches.<name> instead of role, bot or default bindings (exclusive with --cli)").option("--cli <name>", "Explicit adapter name (see bots adapters)").option("--provider <name>", "Explicit provider override").option("--model <id>", "Explicit model override").option("--thinking <level>", "Explicit thinking / effort override").option("--fallback [index]", "Use fallback launch entry (default index: 0)").option("--ephemeral", "Request a temporary session where supported", false).option("--board", "Force the single-instance board on and expose BOTS_BOARD_URL (top-level launches mount under it)").option("--no-board", "Disable the board for this launch even when enabled by default or config");
}
function buildPlanFromOpts(botRef, opts, passthrough = [], fallbackCwd, team) {
  if (!botRef && !team && !opts.role) throw new Error("Expected <bot-ref> or --role <role>.");
  const homeOpts = workspaceHomeOpts({ home: opts.home, global: Boolean(opts.global) });
  const effectiveFallback = opts.global ? process.cwd() : fallbackCwd;
  return buildLaunchPlan(botRef ?? "", {
    team,
    role: opts.role,
    homeOpts,
    callerCwd: process.cwd(),
    cwd: opts.cwd ?? effectiveFallback,
    repo: opts.repo === false ? null : opts.repo,
    noRepo: opts.repo === false,
    bg: Boolean(opts.bg),
    asyncDelivery: Boolean(opts.async),
    blockedTimeout: opts.blockedTimeout,
    watch: opts.watch,
    name: opts.name,
    scope: opts.scope,
    brief: opts.brief,
    task: opts.task,
    mode: opts.mode,
    launch: opts.launch,
    cli: opts.cli,
    provider: opts.provider,
    model: opts.model,
    thinking: opts.thinking,
    fallbackIndex: parseFallbackOption(opts.fallback),
    ephemeral: Boolean(opts.ephemeral),
    board: opts.board,
    passthrough
  });
}
function boardReasonLabel(reason) {
  if (reason === "--no-board") return "--no-board";
  if (reason === "--board") return "--board";
  if (reason === "config") return "config board=false";
  if (reason === "hc-unavailable") return "hc unavailable";
  return reason ?? "disabled";
}
function printLaunchPlan(plan, asJson) {
  if (asJson) {
    console.log(JSON.stringify(plan, null, 2));
    return;
  }
  console.log(`${import_picocolors7.default.dim("home:")}     ${plan.home}`);
  if (plan.team) {
    const { team, role, runId, spawn: spawn5 } = plan.team;
    console.log(`${import_picocolors7.default.dim("team:")}     ${team} / ${role} | run=${runId} | spawn=[${spawn5.join(", ")}]`);
  }
  if (plan.isExternalPeer) {
    console.log(`${import_picocolors7.default.dim("peer:")}     ${plan.peerLabel} -> ${plan.botHome}`);
  }
  console.log(`${import_picocolors7.default.dim("bot:")}      ${plan.bot.name} (${plan.bot.source}) -> ${plan.bot.dir}`);
  console.log(
    `${import_picocolors7.default.dim("launch:")}    ${plan.launch.matchedBy}${plan.launch.name ? " -> launches." + plan.launch.name : ""} -> ${plan.launch.cli} / ${plan.launch.provider ?? "default"} / ${plan.launch.model ?? "(default)"} (${plan.launch.thinking ?? "-"})`
  );
  if (plan.launch.envKeys?.length) console.log(`${import_picocolors7.default.dim("env keys:")}  ${plan.launch.envKeys.join(", ")}`);
  if (plan.launch.sourceFile) console.log(`${import_picocolors7.default.dim("source:")}   ${plan.launch.sourceFile}`);
  console.log(`${import_picocolors7.default.dim("mode:")}     ${plan.mode} | spawn=${plan.bot.spawn}`);
  console.log(`${import_picocolors7.default.dim("cwd:")}      ${plan.cwd}`);
  const { requested, effective, matchedRoot, supported } = plan.cliCommand.trust;
  const origin = plan.config.sources.trust;
  console.log(`${import_picocolors7.default.dim("trust:")}    ${requested} -> ${effective} (${supported ? "per-launch" : "native only"})` + (matchedRoot ? ` root=${matchedRoot}` : "") + (origin ? ` via ${origin.key} in ${origin.file}` : ""));
  if (plan.repoContext) {
    console.log(
      `${import_picocolors7.default.dim("repo:")}     ${plan.repoContext.repoRoot} -> ${plan.repoContext.dir} (${plan.repoContext.exists ? "found" : "none"})`
    );
  }
  if (plan.cliCommand.context.promptFiles.length > 0) {
    console.log(
      `${import_picocolors7.default.dim("prompts:")}  ${plan.cliCommand.context.promptFiles.map((p2) => `[${p2.layer}] ${p2.path}`).join(", ")}`
    );
  }
  if (plan.cliCommand.context.skillPaths.length > 0) {
    console.log(`${import_picocolors7.default.dim("skills:")}   ${plan.cliCommand.context.skillPaths.join(", ")}`);
  }
  if (plan.board.enabled) {
    const board = plan.board;
    const parent = board.mount === "board" ? `parent=${board.parent ?? "bots-board"} (outlive-parent, no-notify)` : board.mount === "agent" ? `parent=${board.parent ?? "-"} (preserved)` : "parent=-";
    const attach = board.attach ? `attach=${board.attachCommand ?? "hc attach --history 200 <id>"}` : "attach=off";
    const boardParent = `board-parent=${board.boardParent ?? "-"}`;
    const link = `link=${board.link?.name ?? "-"}`;
    const mount = `mount=${board.mount ?? "-"}`;
    const state = board.action === "reuse" ? `reuse ${board.url}${board.hostHome ? ` (hostHome=${board.hostHome})` : ""}` : `will-start ${baseUrlFor(board.host, board.port, board.publicUrl)} on run`;
    console.log(`${import_picocolors7.default.dim("board:")}    ${state} [${parent}; ${attach}; ${mount}; ${boardParent}; ${link}]`);
  } else {
    const why = boardReasonLabel(plan.board.reason);
    console.log(`${import_picocolors7.default.dim("board:")}    disabled (${why})`);
  }
  console.log(`${import_picocolors7.default.dim("command:")}  ${formatCommand(plan.cliCommand.cmd, plan.cliCommand.args)}`);
  if (plan.hcCommand) {
    console.log(`${import_picocolors7.default.dim("hc:")}       ${formatCommand(plan.hcCommand.cmd, plan.hcCommand.args)}`);
  }
  if (plan.watcher) {
    console.log(`${import_picocolors7.default.dim("watcher:")}  ${plan.watcher.name} | async delivery | blocked timeout=${plan.watcher.blockedTimeout}s | ${plan.watcher.files.join(" or ") || (plan.watcher.notifyOnFailure ? "delivery errors only" : "delivery only")}`);
  }
  if (plan.taskEnvelope) {
    console.log(`${import_picocolors7.default.dim("envelope:")} ${plan.taskEnvelope}`);
  }
  for (const note of plan.cliCommand.notes) {
    console.log(`${import_picocolors7.default.yellow("note:")}     ${note}`);
  }
}
function registerTeamCommands(program2, passthrough) {
  const team = program2.command("team").description("Compose bots as a team with role-specific instructions and dispatch rules");
  team.command("init <team>").description("Create a team with one leader").option("--home <dir>", "Workspace directory").option("-g, --global", "Use the personal workspace ~/.herdr-bots/").option("--bot <bot-ref>", "Existing leader bot", "coordinator").option("--local", "Create a private team in teams.local/").action((name, opts) => {
    const dir = initTeam(resolveBotsPaths(workspaceHomeOpts(opts)), name, opts.bot, !!opts.local);
    console.log(`Created team ${name} at ${dir}`);
  });
  team.command("ls").description("List teams and leaders").option("--home <dir>", "Workspace directory").option("-g, --global", "Use the personal workspace ~/.herdr-bots/").option("--json", "Output JSON").action((opts) => {
    const paths = resolveBotsPaths(workspaceHomeOpts(opts));
    const teams = teamNames(paths).map((name) => loadTeam(paths, name));
    if (opts.json) console.log(JSON.stringify(teams, null, 2));
    else if (!teams.length) console.log("No teams found. Create one with bots team init <name>.");
    else for (const t of teams) console.log(`${t.name} (${t.source}) leader=${t.leader}  ${t.description}`);
  });
  team.command("show <team>").description("Show effective role bindings and dispatch rules").option("--home <dir>", "Workspace directory").option("-g, --global", "Use the personal workspace ~/.herdr-bots/").option("--json", "Output JSON").action((name, opts) => {
    const t = loadTeam(resolveBotsPaths(workspaceHomeOpts(opts)), name);
    if (opts.json) return console.log(JSON.stringify(t, null, 2));
    console.log(`${name} (${t.source}) leader=${t.leader}  ${t.dir}`);
    for (const [role, member] of Object.entries(t.roles)) {
      console.log(`${role} -> ${member.bot} (${member.mode}) spawn=[${member.spawn.join(", ")}] skills=[${member.skills.join(", ")}]`);
    }
  });
  addCommonLaunchOptions(team.command("resolve <team>").description("Preview the leader or a specific role").option("--role <role>", "Preview this role").option("--all", "Summarize all effective roles for this cwd").option("--json", "Output JSON"), "Target cwd (default: current directory)").action(async (name, opts) => {
    if (opts.all) {
      if (opts.role !== void 0) throw new Error("Choose either --all or --role.");
      const t = loadTeam(resolveBotsPaths(workspaceHomeOpts(opts)), name);
      const roles = [];
      for (const role of Object.keys(t.roles)) {
        const plan = await buildPlanFromOpts(void 0, { ...opts, role }, passthrough, process.cwd(), name);
        roles.push({ ...launchSummary(plan), spawn: t.roles[role].spawn });
      }
      if (opts.json) return console.log(JSON.stringify({ team: name, leader: t.leader, roles }, null, 2));
      console.log(`${name} leader=${t.leader} cwd=${roles[0].cwd}`);
      for (const { role, bot, mode, spawn: spawn5, launch, trust, board } of roles) {
        const boardAttach = board.attach ? board.attachCommand ?? "hc attach --history 200 <id>" : "off";
        const boardText = board.enabled ? ` board=${board.action}${board.url ? ` ${board.url}` : ""}[parent=${board.parent ?? "-"};attach=${boardAttach};mount=${board.mount ?? "-"};board-parent=${board.boardParent ?? "-"};link=${board.link?.name ?? "-"}]` : ` board=disabled(${boardReasonLabel(board.reason)})`;
        console.log(`${role} -> ${bot} (${mode}) spawn=[${spawn5.join(", ")}] ${launch.cli}/${launch.provider ?? "default"}/${launch.model ?? "default"} (${launch.thinking ?? "-"}) trust=${trust}${boardText}`);
      }
      return;
    }
    printLaunchPlan(await buildPlanFromOpts(void 0, opts, passthrough, process.cwd(), name), !!opts.json);
  });
  addCommonLaunchOptions(
    team.command("run <team>").description("Start a new team run at the leader").option("--json", "Include launch metadata in the --bg --async receipt"),
    "Target cwd (default: current directory)"
  ).action(async (name, opts) => {
    process.exitCode = executeLaunchPlan(await buildPlanFromOpts(void 0, opts, passthrough, process.cwd(), name), !!opts.json);
  });
}
function registerRunCommands(program2, passthrough = []) {
  registerTeamCommands(program2, passthrough);
  addCommonLaunchOptions(
    program2.command("resolve [bot-ref]").option("--role <role>", "Preview an allowed child role in the current team").description("Dry-run: show composed cwd+bot+repo context, launch, and exact command; forward native CLI args after --").option("--json", "Output JSON", false),
    "Working directory for the launched agent (defaults to bot dir)"
  ).action(async (botRef, opts) => {
    const plan = await buildPlanFromOpts(botRef, opts, passthrough);
    printLaunchPlan(plan, Boolean(opts.json));
  });
  addCommonLaunchOptions(
    program2.command("run [bot-ref]").option("--role <role>", "Launch an allowed child role in the current team").description("Launch a bot interactively or managed in background via hc (--bg); forward native CLI args after --").option("--json", "Include launch metadata in the --bg --async receipt"),
    "Working directory for the launched agent (defaults to bot dir)"
  ).action(async (botRef, opts) => {
    const plan = await buildPlanFromOpts(botRef, opts, passthrough);
    process.exitCode = executeLaunchPlan(plan, Boolean(opts.json));
  });
}

// src/commands/setup.ts
var import_picocolors8 = __toESM(require_picocolors(), 1);
function registerSetupCommand(program2) {
  program2.command("setup").description("Initialize self-contained .herdr-bots/ in a workspace (zero global state)").option("--home <dir>", "Target workspace directory (defaults to current cwd)").option("-g, --global", "Use the personal workspace ~/.herdr-bots/").option("--extends <configPath>", "Inherit a config file when creating config.local.jsonc").option("--migrate", "Back up and rename bot memory.local.md files to AGENTS.local.md", false).option("--ignore-repos", "Add repos/ to .herdr-bots/.gitignore (recommended for public repos)", false).option("--with-console", "Scaffold the user-facing console bot (mode=rw, spawn=allowed)", false).option("--with-coordinator", "Scaffold the project coordinator bot (mode=rw, spawn=allowed)", false).option("--json", "Output JSON", false).action((opts) => {
    const homeOpts = workspaceHomeOpts(opts);
    const result = setupHome({
      homeDir: homeOpts.homeDir ?? process.cwd(),
      extendsConfig: opts.extends ?? null,
      migrate: Boolean(opts.migrate),
      ignoreRepos: Boolean(opts.ignoreRepos),
      withConsole: Boolean(opts.withConsole),
      withCoordinator: Boolean(opts.withCoordinator)
    });
    if (opts.json) {
      console.log(JSON.stringify(result, null, 2));
      return;
    }
    console.log(`${import_picocolors8.default.green("Initialized")} .herdr-bots/ in: ${result.home}`);
    if (result.updatedGitignore) {
      console.log(`Updated ignore rules: ${result.gitignoreFile}`);
    }
    for (const { from, to, backup } of result.migratedInstructions) {
      console.log(`Migrated ${from} -> ${to} (backup: ${backup})`);
    }
    const action = result.createdLocalConfig ? "Created" : "Kept";
    console.log(`${action} local configuration: ${result.localConfigFile}`);
    if (result.createdConsole) {
      console.log(`Created console bot: ${result.botsDir}/console`);
    }
    if (result.createdCoordinator) {
      console.log(`Created root coordinator bot: ${result.botsDir}/coordinator`);
    }
    console.log(import_picocolors8.default.dim("Run bots doctor to check configuration and CLI availability."));
  });
}

// src/commands/index.ts
function registerCommands(program2, passthrough = []) {
  registerSetupCommand(program2);
  registerConfigCommand(program2);
  registerListCommands(program2);
  registerAdaptersCommand(program2);
  registerBoardCommand(program2);
  registerAskCommand(program2);
  registerInboxCommand(program2);
  registerRunCommands(program2, passthrough);
  registerInitCommand(program2);
  registerRepoCommand(program2);
  registerMemoryCommand(program2);
  registerDocCommand(program2);
  registerDoctorCommand(program2);
}

// src/core/skill-manual.ts
var references = new URL(
  import.meta.url.endsWith(".mjs") ? "../references/" : "../../skills/herdr-bots/references/",
  import.meta.url
);
var adapterGuide = new URL("how-to-adapt-new-cli.md", references);
var teamGuide = new URL("choosing-a-team.md", references);
var setupGuide = new URL("install-and-setup.md", references);
var botGuide = new URL("authoring-bots.md", references);
var teamsGuide = new URL("teams.md", references);
var boardGuide = new URL("board.md", references);
var BOTS_SKILL_MANUAL = `# bots manual (herdr-bots)

Use \`bots <command> --help\` for exact flags. In a launched session, run \`bots\` directly. In a project shell, substitute \`node .agents/skills/herdr-bots/scripts/bots.mjs\`. Review workspace adapter code before diagnostics or previews. Node executes it with your permissions.

## Choose the next command

| Task | Inspect first | Act |
| --- | --- | --- |
| Ongoing conversation | \`bots resolve console --cwd . --json\` | \`bots run console --cwd .\` |
| One project | \`bots resolve coordinator --cwd . --json\` | \`bots run coordinator --cwd .\` |
| Local or peer bot | \`bots resolve <bot-ref> --cwd . --json\` | \`bots run <bot-ref> --cwd .\` |
| Team | \`bots team resolve <team> --all --cwd . --json\`, then preview the leader without \`--all\` | \`bots team run <team> --cwd .\` |
| Allowed child in this run | \`bots resolve --role <role> --cwd . --json\` | \`bots run --role <role> --cwd .\` |
| User decision or form | \`bots board status --json\` / \`bots resolve <bot> --json\` | \`bots ask ...\` or \`bots run <bot>\` (top-level runs auto-mount \`bots-board\` when \`hc\` is available) |

These examples start interactive sessions. For delegated work, add the handoff flags below to **both** commands. Check the plan before launching. Bare \`bots\` prints help.

## Delegate and verify

Confirm authorization, a direct owner and one writer per worktree. Console clarifies intent and verifies reports. Coordinator reads the target repository rules, executes directly or organizes permitted subtasks. Keep rework with the original assignee and scope.

[Choosing a team](${teamGuide.href}) covers when to split, how to check contracts and how to recover a partial delivery. In an active team, skip setup and follow [First assignment](${teamGuide.href}#first-assignment). Check \`bots team show "$BOTS_CURRENT_TEAM"\`, \`BOTS_CURRENT_ROLE\`, \`BOTS_TEAM_SPAWN\` and \`BOTS_TEAM_RUN_ID\`. Use only allowed roles. Find contracts in \`BOTS_TEAM_DIR\`.

\`\`\`sh
bots resolve reviewer --cwd . --bg --async --scope review-v1 --task "Check the diff and report evidence" --json
bots run reviewer --cwd . --bg --async --scope review-v1 --task "Check the diff and report evidence" --json
\`\`\`

1. Check \`home\`, \`cwd\`, \`mode\`, \`launch\`, \`cliCommand.trust\`, \`cliCommand.context\` and \`watcher.owner\`. Use \`--brief <file>\` for longer instructions. Keep secrets out of arguments.
2. Save the launch receipt separately. Record \`scope\`, \`owner\`, \`target\`, \`watcher\` and actual team \`runId\`. A top-level preview ID is provisional. \`pending\` means queued. Yield when only waiting remains.
3. On notification, inspect \`hc get <target>\` and \`hc read <watcher>\`. Successful submission is silent inside hc. \`sent\` confirms delivery. For \`delivery=blocked\`, let the operator handle the prompt in the original terminal. The watcher resumes on idle within \`--blocked-timeout\` (default 300 seconds). Inspect the original IDs before retrying failed or uncertain delivery.
4. Finish and verify agreed files before reporting. Match the reply address to \`labels.owner\` from \`hc get "$HC_TERMINAL_ID"\`. Use \`hc send "$OWNER" "$MESSAGE"\` for one scoped \`[RESULT]\` with evidence and limits or a \`[BLOCKED]\` escalation. Keep the same owner.
5. Verify actual outputs and exit codes. Leaders own internal reviews and cleanup. After acceptance, remove owned terminals and watchers with \`hc kill\` and \`hc rm\`.

Check \`terminalName\` in the background preview. Generated names that exceed 32 characters or violate hc syntax get a readable prefix and a short hash. The original \`--scope\` stays intact. An invalid explicit \`--name\` fails during preview.

Plain \`--bg\` waits for initial task delivery. With \`--async\`, use \`--watch <new-file>\` only when the direct assignee cannot reply. The first nonempty handoff file wakes the owner. See [delivery states, receipts and file handoffs](${teamsGuide.href}#asynchronous-handoff).

## Set up and select a workspace

\`\`\`sh
bots setup --home . --with-console --with-coordinator
bots doctor --home .
bots ls --home .
\`\`\`

Use Node.js 20+, hc and an authenticated coding CLI. Each template flag works independently. Plain setup creates the workspace alone. Setup refreshes offline schemas under \`runtime/schemas/\` and preserves existing configuration, bots and sessions. Use \`--extends <path>\` for a different initial parent or \`--ignore-repos\` to ignore repository memory.

- **Workspace selection.** Choose \`--home <dir>\` or \`-g|--global\` for the personal workspace \`~/.herdr-bots/\`. The two flags are mutually exclusive. Otherwise \`setup\` targets the current directory. Existing workspace selection uses \`$HERDR_BOTS_HOME\` then the nearest ancestor with \`.herdr-bots/\`. Ordinary projects skip the personal workspace.
- **Execution directory.** \`--cwd\` sets where the agent works. An ordinary bot, including the Console and Coordinator templates, defaults to its bot directory. Teams, child roles and calls with \`-g\` use the caller's cwd. Pass \`--cwd .\` for the current project.
- **Runtime.** Agents inherit \`HERDR_BOTS_HOME\` and the caller's \`.herdr-bots/runtime/bin/bots\` on \`PATH\`. When the CLI entry lives inside a linked Git worktree whose checkout differs from \`callerHome\`, the caller \`runtime/bin\` stays untouched and the shim materializes under \`.herdr-bots/runtime/bin-alt/<hash>/\` with that directory prepended instead. Windows uses \`bots\` for Git Bash and code-page-independent \`bots.cmd\` with \`herdr-bots-launcher.ps1\` for cmd and PowerShell. Previews leave the shim untouched.
- **Repository scripts.** During guided setup, read \`package.json\` scripts, hooks and package manager details without executing them. Reuse an equivalent entry such as \`npm run bots -- run console --cwd .\`. Skip projects without scripts support. Show the exact file, unused name and commands and get explicit consent before editing.
- **Optional global command.** Follow the [npm preflight](${setupGuide.href}#optional-global-command). Inspect \`npm prefix -g\` and back up conflicting launchers or package directories. npm may replace files on update. Never use \`--force\`. Copy with \`npm install -g --install-links <local Skill directory>\` and remove with \`npm uninstall -g herdr-bots\`. npm's install scope leaves workspace selection unchanged.

## Trace a launch

- **Bot source.** Try \`reviewer\`, a peer alias such as \`tools:reviewer\` or a direct path such as \`../tools:reviewer\`. Inspect \`bots peers\` and \`bot.dir\`. Shared aliases live in \`.herdr-bots/peers.jsonc\`; local top-level \`peers\` in \`.herdr-bots/config.local.jsonc\` override individual aliases. Private \`bots.local/\` and \`teams.local/\` override shared definitions. Managed peer sessions stay in the caller's \`runtime/sessions/\`.
- **Launch.** The caller reads \`.herdr-bots/config.local.jsonc\`. A new workspace sets \`defaults.launch\` to Pi. Use \`bots config [bot-ref] --json\` or \`bots config --role <team/role>\` to inspect the selected launch. Use \`bots config --edit\` in a terminal to create or edit \`launches.<name>\` and select a launch for a target. Explicit \`--launch <name>\` wins over a role, the exact bot reference and the workspace default. Each launch and its fallback entries can use inline settings or a name from \`launches\`. Command, env and args stay with their defining launch. Keep secrets out of settings and arguments. [Configure launches](${setupGuide.href}#4-configure-configlocaljsonc).
- **Overrides.** Preview \`--launch <name>\` (exclusive with \`--cli\`), \`--cli\`, \`--provider\`, \`--model\`, \`--thinking\`, \`--fallback [index]\` (first is 0), \`--mode ro\` or \`--ephemeral\` with the intended launch flags. An unknown launch name fails. Switching CLI discards the previous launch's options. Pass one-off native CLI arguments after \`--\` on \`run\`, \`resolve\`, \`team run\` and \`team resolve\` (for example \`bots run console --cwd . -- --continue\`); runtime passthrough allows session continuation flags and ordinary arguments while rejecting managed trust, permission, sandbox, tool, model, context and session-isolation flags, NUL bytes and \`--ephemeral\` combined with continuation.
- **Context.** Session rules always load. Inspect \`cliCommand.context.promptFiles\`, \`skillPaths\` and \`missingSkillPaths\`. The target repository supplies project rules. Bot and saved repository instructions follow. A team adds team and role instructions and selected team skills. Use \`--repo <path>\` to select saved memory or \`--no-repo\` to skip it.
- **Filters.** Check \`config.sources\`. Set \`defaults.context\` and \`defaults.skills\` by scope (\`cwd\`, \`bot\`, \`repo\`). Override by exact bot reference, then team role. Context takes booleans. Skills take booleans or directory names in a list. Empty lists disable the source. [Filter examples](${botGuide.href}#local-context-and-skill-filters).
- **Trust.** Review project code before setting \`trustedRoots\`. Policies are \`inherit\`, \`always\` and \`never\`. Pi accepts grants and denials. AGY grants trust to the current directory for one session. Codex marks the current directory trusted or untrusted with a per-launch override. Unsupported grants warn and unsupported denials stop the launch. Tool permissions remain separate. [Check project trust](${setupGuide.href}#project-trust).
- **Adapters.** \`bots adapters --json\` shows sources, binaries and capabilities. \`bots doctor\` checks configured binaries including fallbacks. [How to adapt a new CLI](${adapterGuide.href}).

## Ask the user on the board

\`bots board [start]\` (or \`--bg\`) runs the unique local Kanban and ask board; \`bots board status --json\` and \`bots board stop --json\` inspect or stop it. For parallel tasks waiting on a decision, structured choice, approval or form, use \`bots ask\` with \`--title\`, optional \`--summary\`, \`--scope\`, \`--reply-to\`, repeatable \`--field\`, \`--file\` and \`--spec\`. Its text and \`--json\` output contain \`id\`, \`url\`, \`boardRunning\`, \`replyTo\` and \`nextStep\`/\`guidance\`: send the direct URL to the user and wait for the \`[BOARD_REPLY]\` message after they submit. \`--field\` uses \`name:type:label[:opts][:required][:default=value]\` with \`text\`, \`textarea\`, \`select\`, \`multiselect\` and \`boolean\`; non-option types may omit options and order \`required\`/\`default=\` freely, and default values may contain colons. Use \`bots inbox ls/show/reply\` when no browser is available; it shares validation, atomic save and \`hc send\` delivery with the web form. Top-level \`run\` / \`team run\` auto-detect or start the unique \`bots-board\` when local \`hc\` is available, mount plain terminals with \`--parent <boardId> --outlive-parent --no-notify\`, and pass the non-sensitive \`BOTS_BOARD_URL\`; the single \`bots-board\` server always starts detached with \`--no-parent --outlive-parent --no-notify --rm\`. In a \`herdr-app\` Tab (caller terminal has non-empty \`labels["herdr.tab"]\`) top-level foreground launches the bot directly in the current Tab and spawns one lightweight \`kind=board-link\` child terminal (\`--parent <callerTabId> --no-notify --rm\`, name \`bots-board-<callerTabId>\` with collision suffix) that holds the sole session lease, prints a concise status block with the clickable token \`openUrl\`, releases on \`SIGINT\`/\`SIGTERM\`/\`SIGHUP\` or Bot exit, and falls back to the wrapper PID lease if spawn fails. Child derivations keep their original parent/owner, explicit \`--bg\` in a herdr Tab keeps \`--parent <callerTabId>\` and its own agent lease, plain terminals keep the board mount and foreground TTY \`hc run --bg\` + \`hc attach --history 200\`, and \`--no-board\` or config \`board: false\` disables. Foreground \`bots board\` reports its labeled \`hcTerminal\` and handles \`SIGHUP\` with the same graceful cleanup as \`SIGINT\`/\`SIGTERM\`. \`resolve\` stays strictly read-only and shows mount, parent, attach, \`boardParent\` (always null) and planned \`link\` metadata. The token stays in \`0600\` \`server.json\`, never in \`hc\` labels or arguments. Workspace \`config.local.jsonc\` (including \`extends\` layers) supports a top-level \`board\` object with \`host\`, \`port\` and \`publicUrl\`, merged field by field; \`publicUrl: null\` clears an inherited value, and \`host\` accepts \`iface:<name>\` resolved through pure Node \`os.networkInterfaces()\` to the first non-internal IPv4 address (falling back to the first IPv4 address) with actionable errors listing available interfaces. Precedence is \`bots board\` CLI flags (\`--host\`/\`--port\`/\`--public-url\`) > environment (\`BOTS_BOARD_HOST\`/\`BOTS_BOARD_PORT\`/\`BOTS_BOARD_PUBLIC_URL\`) > top-level \`board\` > defaults (\`127.0.0.1\`/\`4317\`/\`null\`) across \`board\`, \`run\`, \`resolve\`, \`team run\`, \`team resolve\`, \`ask\` and \`inbox\`. Non-loopback hosts and \`publicUrl\` feed binding, discovery, auth cookies, CSRF/Origin checks, SSE events, terminal streams and direct links. Explicit \`bots board\` / \`--bg\` instances stay persistent; boards auto-started by \`run\` / \`team run\` pass \`--internal-auto\` and track authenticated session leases: herdr Tab foreground launches hold a lease through their \`board-link\` terminal, plain-terminal direct foreground runs hold a lease on the wrapper PID, and \`hc run --bg\` runs hold a lease on the spawned agent \`hcTerminal\`. Once the last lease ends, auto-managed boards wait an idle grace (default 30 seconds, integer milliseconds via \`BOTS_BOARD_IDLE_GRACE_MS\`), then stop gracefully and remove \`server.json\` and the start lock; explicit board reuse promotes an auto-managed instance to persistent mode and cancels the idle timer. \`/api/sessions/acquire\`, \`/api/sessions/release\`, \`/api/lifecycle/persist\`, \`/api/health\`, \`/api/items\` and SSE \`lifecycle\` expose \`{ activeSessions, autoShutdown, idleGraceMs, shutdownAt }\`; the board Web UI shows a live tabular badge in \`.c-side-brand\`, and \`bots board status --json\` reports \`autoShutdown\` and \`activeSessions\`. [Board guide](${boardGuide.href}) covers the refined three-pane Web UI, terminal drawer, Markdown safety, multi-workspace registration, delivery retry/forwarding and security guardrails.

## Create bots and teams

\`\`\`sh
bots init <name> [--local] [--template console|coordinator] [--mode ro|rw] [--spawn allowed|forbidden] [--description <text>]
bots team ls [--json]
bots team init <team> [--bot <bot-ref>] [--local]
bots team show <team> [--json]
bots team resolve <team> [--role <role> | --all] [--cwd <dir>] [--json]
\`\`\`

[Author a bot](${botGuide.href}) for reusable instructions and skills. [Configure a team](${teamsGuide.href}) to bind existing bots to roles. Roles can narrow permissions. Each child must be reachable from the leader. Use \`roles["team/role"]\` in local config to override the bot, launch, trust or base context.

## Read and write durable knowledge

\`\`\`sh
bots repo ls [--json]
bots repo path [--cwd <dir> | --repo <path>] [--json]
bots repo read [--cwd <dir> | --repo <path>] [--file AGENTS.md]
bots repo write [--cwd <dir> | --repo <path>] [--file AGENTS.md] [--append] [--content <text>]
bots memory path [<bot-ref>] [--file AGENTS.local.md]
bots memory read [<bot-ref>] [--file AGENTS.local.md]
bots memory write [<bot-ref>] [--file AGENTS.local.md] [--append] [--content <text>]
bots doc read <bot-ref> [--file AGENTS.md]
bots doc write <bot-ref> [--file AGENTS.md] [--append] [--content <text>]
\`\`\`

Read first. Writes replace content unless \`--append\` is set. Omit \`--content\` to read stdin. Exclude secrets, personal information and scratch notes.

- \`repo\` stores target knowledge in the caller's \`repos/<repo-path>/\`. Git worktrees share the main checkout's memory. Inside the caller's workspace, use \`--repo .\` on both memory commands and launches to include the current project.
- \`memory\` stores one bot's local notes. Custom files must match \`*.local.*\`. \`AGENTS.local.md\` wins when both memory files exist. \`setup --migrate\` backs up and renames a lone \`memory.local.md\`.
- \`doc\` manages bot definitions. Shared writes and shared \`init\` require a cwd inside the owning repository. Personal shared writes require a cwd inside \`~/.herdr-bots/\`. Repository and bot memory can be written from another workspace.
`;

// src/cli.ts
function readPackageVersion() {
  if ("0.1.0") {
    return "0.1.0";
  }
  try {
    const pkg = JSON.parse(readFileSync15(join12(PACKAGE_ROOT, "package.json"), "utf8"));
    return pkg.version ?? "0.0.0";
  } catch {
    return "0.0.0";
  }
}
function createProgram(passthrough = []) {
  const program2 = new Command();
  program2.name("bots").description("Simple Harness, Bots Anywhere \u2014 self-contained .herdr-bots/ runner for herdr-core (hc)").version(readPackageVersion(), "-V, --version", "Show CLI version").option("--skill", "Print full agent usage manual (Markdown)").showHelpAfterError("(add --help for usage information)");
  registerCommands(program2, passthrough);
  program2.action((opts) => {
    if (opts.skill) {
      process.stdout.write(BOTS_SKILL_MANUAL);
      return;
    }
    program2.outputHelp();
  });
  return program2;
}
function supportsPassthrough(argv) {
  const command = argv[2];
  if (command === "run" || command === "resolve") return true;
  return command === "team" && (argv[3] === "run" || argv[3] === "resolve");
}
async function runCli(argv = process.argv) {
  if (argv.slice(2).length === 1 && argv[2] === "--skill") {
    process.stdout.write(BOTS_SKILL_MANUAL);
    return;
  }
  try {
    const delimiter2 = argv.indexOf("--", 2);
    const mainArgv = delimiter2 === -1 ? argv : argv.slice(0, delimiter2);
    const passthrough = delimiter2 === -1 ? [] : argv.slice(delimiter2 + 1);
    if (passthrough.length > 0 && !supportsPassthrough(mainArgv)) {
      throw new Error('Arguments after "--" are only supported for run, resolve, team run and team resolve.');
    }
    const program2 = createProgram(passthrough);
    await program2.parseAsync(mainArgv);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`${import_picocolors9.default.red("bots:")} ${message}`);
    process.exit(1);
  }
}

// src/entry.ts
if (process.argv[2] === "--internal-board-deliver") {
  try {
    runDeliveryLoop(process.argv[3], process.argv[4]);
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  }
} else if (process.argv[2] === "--internal-launch-env") {
  try {
    process.exitCode = runWithEnvironment(process.argv.slice(3));
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  }
} else {
  await runCli(process.argv);
}
