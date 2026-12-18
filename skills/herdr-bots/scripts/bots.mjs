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
  } catch (e) {
    throw mod = 0, e;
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
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// node_modules/picocolors/picocolors.js
var require_picocolors = __commonJS({
  "node_modules/picocolors/picocolors.js"(exports, module) {
    var p = process || {};
    var argv = p.argv || [];
    var env = p.env || {};
    var isColorSupported = !(!!env.NO_COLOR || argv.includes("--no-color")) && (!!env.FORCE_COLOR || argv.includes("--color") || p.platform === "win32" || (p.stdout || {}).isTTY && env.TERM !== "dumb" || !!env.CI);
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

// src/cli.ts
import { readFileSync as readFileSync8 } from "node:fs";
import { join as join11 } from "node:path";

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
      visibleCommands.sort((a, b) => {
        return a.name().localeCompare(b.name());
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
  compareOptions(a, b) {
    const getSortKey = (option) => {
      return option.short ? option.short.replace(/^-/, "") : option.long.replace(/^--/, "");
    };
    return getSortKey(a).localeCompare(getSortKey(b));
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
function editDistance(a, b) {
  if (Math.abs(a.length - b.length) > maxDistance)
    return Math.max(a.length, b.length);
  const d = [];
  for (let i = 0; i <= a.length; i++) {
    d[i] = [i];
  }
  for (let j = 0; j <= b.length; j++) {
    d[0][j] = j;
  }
  for (let j = 1; j <= b.length; j++) {
    for (let i = 1; i <= a.length; i++) {
      let cost;
      if (a[i - 1] === b[j - 1]) {
        cost = 0;
      } else {
        cost = 1;
      }
      d[i][j] = Math.min(
        d[i - 1][j] + 1,
        // deletion
        d[i][j - 1] + 1,
        // insertion
        d[i - 1][j - 1] + cost
        // substitution
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[a.length][b.length];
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
  similar.sort((a, b) => a.localeCompare(b));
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
  _callParseArg(target, value, previous, invalidArgumentMessage) {
    try {
      return target.parseArg(value, previous);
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
        const m = regex.exec(val);
        return m ? m[0] : def;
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
            value = value.reduce((processed, v) => {
              return myParseArg(declaredArg, v, processed);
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
        (target) => target.negate && optionKey === target.attributeName()
      );
      const positiveOption = this.options.find(
        (target) => !target.negate && optionKey === target.attributeName()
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
var import_picocolors6 = __toESM(require_picocolors(), 1);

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
function isDir(p) {
  return existsSync2(p) && statSync(p).isDirectory();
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
function isSamePath(a, b) {
  return canonicalOrResolve(a) === canonicalOrResolve(b);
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
    localPeersFile: resolve(metaDir, "peers.local.jsonc"),
    localConfigFile: resolve(metaDir, "config.local.jsonc"),
    routingFile: resolve(metaDir, "routing.jsonc"),
    configExampleFile: resolve(metaDir, "config.example.jsonc"),
    runtimeDir: resolve(metaDir, "runtime"),
    runtimeBinDir: resolve(metaDir, "runtime", "bin"),
    sessionsDir: resolve(metaDir, "runtime", "sessions"),
    composedDir: resolve(metaDir, "runtime", "composed"),
    packageConfigExample: resolve(ASSETS_DIR, "config.example.jsonc"),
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

// src/core/docs-store.ts
import { existsSync as existsSync5, mkdirSync as mkdirSync2, readFileSync as readFileSync4, writeFileSync as writeFileSync2 } from "node:fs";
import { basename as basename3, dirname as dirname3 } from "node:path";

// src/core/jsonc.ts
import { readFileSync as readFileSync2 } from "node:fs";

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
var cachedSpaces = new Array(20).fill(0).map((_, index) => {
  return " ".repeat(index);
});
var maxCachedValues = 200;
var cachedBreakLinesWithSpaces = {
  " ": {
    "\n": new Array(maxCachedValues).fill(0).map((_, index) => {
      return "\n" + " ".repeat(index);
    }),
    "\r": new Array(maxCachedValues).fill(0).map((_, index) => {
      return "\r" + " ".repeat(index);
    }),
    "\r\n": new Array(maxCachedValues).fill(0).map((_, index) => {
      return "\r\n" + " ".repeat(index);
    })
  },
  "	": {
    "\n": new Array(maxCachedValues).fill(0).map((_, index) => {
      return "\n" + "	".repeat(index);
    }),
    "\r": new Array(maxCachedValues).fill(0).map((_, index) => {
      return "\r" + "	".repeat(index);
    }),
    "\r\n": new Array(maxCachedValues).fill(0).map((_, index) => {
      return "\r\n" + "	".repeat(index);
    })
  }
};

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

// src/core/jsonc.ts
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

// src/core/registry.ts
import { randomUUID } from "node:crypto";
import { constants, copyFileSync, existsSync as existsSync3, lstatSync, readdirSync as readdirSync2, statSync as statSync2, unlinkSync } from "node:fs";
import { isAbsolute as isAbsolute2, join as join4, resolve as resolve2 } from "node:path";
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
  return existsSync3(targetPath) && statSync2(targetPath).isDirectory();
}
function isFile(targetPath) {
  return existsSync3(targetPath) && statSync2(targetPath).isFile();
}
function resolveSkillPath(botDir, entry) {
  return isAbsolute2(entry) ? entry : resolve2(botDir, entry);
}
var LOCAL_INSTRUCTIONS = "AGENTS.local.md";
var LEGACY_MEMORY = "memory.local.md";
function migrateBotInstructions(paths) {
  const migrated = [];
  for (const root2 of [paths.botsDir, paths.localBotsDir]) {
    if (!isDir2(root2)) continue;
    for (const entry of readdirSync2(root2, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
      const dir = join4(root2, entry.name);
      const from = join4(dir, LEGACY_MEMORY);
      const to = join4(dir, LOCAL_INSTRUCTIONS);
      if (!lstatSync(from, { throwIfNoEntry: false })?.isFile() || existsSync3(to)) continue;
      const backup = join4(paths.runtimeDir, `instructions-${entry.name}-${randomUUID()}.local.md`);
      copyFileSync(from, backup, constants.COPYFILE_EXCL);
      copyFileSync(from, to, constants.COPYFILE_EXCL);
      unlinkSync(from);
      migrated.push({ from, to, backup });
    }
  }
  return migrated;
}
function loadBotFromDir(botDir, name, source, paths) {
  const configFile = join4(botDir, "bot.jsonc");
  const agentsFile = join4(botDir, "AGENTS.md");
  const localSkillsDir = join4(botDir, "skills");
  const local = join4(botDir, LOCAL_INSTRUCTIONS);
  const legacy = join4(botDir, LEGACY_MEMORY);
  const memoryFile = !existsSync3(local) && isFile(legacy) ? legacy : local;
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
    sessionsDir: join4(paths.sessionsDir, name),
    description: typeof raw.description === "string" ? raw.description : "",
    role: typeof raw.role === "string" && raw.role.trim() ? raw.role.trim() : name,
    taskType: typeof raw.taskType === "string" && raw.taskType.trim() ? raw.taskType.trim() : "work",
    mode: modeRaw,
    spawn: spawnRaw,
    inheritCwdContext: raw.inheritCwdContext !== false,
    includeBotsSkill: raw.includeBotsSkill !== false,
    skillPaths,
    tools,
    excludeTools
  };
}
function scanBotsRoot(dirPath, source, paths, resultMap) {
  if (!isDir2(dirPath)) return;
  for (const entry of readdirSync2(dirPath, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    if (entry.name.startsWith(".")) continue;
    const botDir = join4(dirPath, entry.name);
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
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}
function getBot(name, homeOpts) {
  const bots = listBots(homeOpts);
  const found = bots.find((b) => b.name === name);
  if (!found) {
    const available = bots.map((b) => b.name).join(", ") || "(none)";
    throw new Error(`Unknown bot "${name}". Available bots: ${available}`);
  }
  return found;
}

// src/core/repo-docs.ts
import {
  existsSync as existsSync4,
  mkdirSync,
  readdirSync as readdirSync3,
  readFileSync as readFileSync3,
  realpathSync as realpathSync2,
  statSync as statSync3,
  writeFileSync
} from "node:fs";
import { spawnSync } from "node:child_process";
import { basename as basename2, dirname as dirname2, isAbsolute as isAbsolute3, join as join5, relative as relative2, resolve as resolve3 } from "node:path";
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
  if (!existsSync4(abs)) {
    return abs;
  }
  const probeDir = statSync3(abs).isDirectory() ? abs : dirname2(abs);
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
    return dirname2(resolvedGitDir);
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
  const dir = join5(paths.repoDocsDir, encoded);
  const agentsPath = join5(dir, "AGENTS.md");
  const skillsPath = join5(dir, "skills");
  return {
    repoRoot,
    encoded,
    dir,
    exists: existsSync4(dir) && statSync3(dir).isDirectory(),
    agentsFile: existsSync4(agentsPath) && statSync3(agentsPath).isFile() ? agentsPath : null,
    skillsDir: existsSync4(skillsPath) && statSync3(skillsPath).isDirectory() ? skillsPath : null
  };
}
function listRepoDocs(homeOpts) {
  const paths = resolveBotsPaths(homeOpts);
  if (!existsSync4(paths.repoDocsDir)) return [];
  const items = [];
  for (const entry of readdirSync3(paths.repoDocsDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const dir = join5(paths.repoDocsDir, entry.name);
    const agentsPath = join5(dir, "AGENTS.md");
    const skillsPath = join5(dir, "skills");
    const skillNames = existsSync4(skillsPath) && statSync3(skillsPath).isDirectory() ? readdirSync3(skillsPath, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort() : [];
    items.push({
      encoded: entry.name,
      dir,
      hasAgents: existsSync4(agentsPath) && statSync3(agentsPath).isFile(),
      skills: skillNames
    });
  }
  return items.sort((a, b) => a.encoded.localeCompare(b.encoded));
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
  if (!existsSync4(targetFile)) {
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
  mkdirSync(dirname2(targetFile), { recursive: true });
  if (append && existsSync4(targetFile)) {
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

// src/core/docs-store.ts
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
  if (!existsSync5(targetFile)) {
    throw new Error(`Bot memory file not found: ${targetFile}`);
  }
  return {
    bot: bot.name,
    home: bot.home,
    file: targetFile,
    content: readFileSync4(targetFile, "utf8")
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
  mkdirSync2(dirname3(targetFile), { recursive: true });
  if (append && existsSync5(targetFile)) {
    const existing = readFileSync4(targetFile, "utf8");
    const sep3 = existing.length === 0 || existing.endsWith("\n") ? "" : "\n";
    writeFileSync2(targetFile, `${existing}${sep3}${content}`, "utf8");
  } else {
    writeFileSync2(targetFile, content, "utf8");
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
  if (!existsSync5(targetFile)) {
    throw new Error(`Bot document not found: ${targetFile}`);
  }
  return {
    bot: bot.name,
    source: bot.source,
    home: bot.home,
    file: targetFile,
    content: readFileSync4(targetFile, "utf8")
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
  const nextContent = append && existsSync5(targetFile) ? (() => {
    const existing = readFileSync4(targetFile, "utf8");
    const sep3 = existing.length === 0 || existing.endsWith("\n") ? "" : "\n";
    return `${existing}${sep3}${content}`;
  })() : content;
  if (basename3(targetFile) === "bot.jsonc") {
    const parsed = parseJsonc(nextContent, targetFile);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("Invalid bot.jsonc content: expected a JSON object.");
    }
  }
  mkdirSync2(dirname3(targetFile), { recursive: true });
  writeFileSync2(targetFile, nextContent, "utf8");
  return {
    bot: bot.name,
    source: bot.source,
    home: bot.home,
    file: targetFile,
    append: Boolean(append)
  };
}

// src/core/peers.ts
import { existsSync as existsSync6 } from "node:fs";
import { isAbsolute as isAbsolute4, resolve as resolve4 } from "node:path";
function readPeersFile(filePath, baseHome) {
  if (!existsSync6(filePath)) return {};
  const raw = readJsoncFile(filePath);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error(`Invalid peers config (${filePath}): expected a JSON object.`);
  }
  const map = raw.peers && typeof raw.peers === "object" && !Array.isArray(raw.peers) ? raw.peers : raw;
  const out = {};
  for (const [alias, target] of Object.entries(map)) {
    if (alias === "peers" || map === raw && alias === "$schema") continue;
    if (typeof target !== "string" || !target.trim()) {
      throw new Error(`Invalid peer target for "${alias}" in ${filePath}: expected non-empty string.`);
    }
    const expanded = expandTilde(target.trim());
    const abs = isAbsolute4(expanded) ? expanded : resolve4(baseHome, expanded);
    out[alias] = normalizeHomePath(abs);
  }
  return out;
}
function loadPeers(homeOpts) {
  const paths = resolveBotsPaths(homeOpts);
  return {
    ...readPeersFile(paths.peersFile, paths.home),
    ...readPeersFile(paths.localPeersFile, paths.home)
  };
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
    const current = resolveBotsPaths(homeOpts);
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
    const current = resolveBotsPaths(homeOpts);
    callerHome = current.home;
    peers = loadPeers(homeOpts);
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
    const abs = isAbsolute4(expanded) ? expanded : resolve4(callerCwd, expanded);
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
    `Unknown peer alias "${targetSpec}" in "${rawRef}". Available peers: ${availablePeers}. Define aliases in .herdr-bots/peers.jsonc (or peers.local.jsonc), or pass a path like "../other-repo:${botName}".`
  );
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
var import_picocolors = __toESM(require_picocolors(), 1);

// src/core/runner.ts
import { randomUUID as randomUUID5 } from "node:crypto";
import {
  copyFileSync as copyFileSync3,
  cpSync,
  existsSync as existsSync11,
  mkdirSync as mkdirSync5,
  readFileSync as readFileSync7,
  realpathSync as realpathSync5,
  renameSync as renameSync3,
  rmSync as rmSync3,
  statSync as statSync8,
  writeFileSync as writeFileSync6
} from "node:fs";
import { spawnSync as spawnSync2 } from "node:child_process";
import { delimiter, dirname as dirname7, join as join10, resolve as resolve7 } from "node:path";

// src/adapters/index.ts
import { createHash } from "node:crypto";
import { existsSync as existsSync8, readFileSync as readFileSync5, statSync as statSync5 } from "node:fs";
import { basename as basename4, dirname as dirname5, join as join7 } from "node:path";

// src/core/local-config.ts
import { randomUUID as randomUUID2 } from "node:crypto";
import { copyFileSync as copyFileSync2, existsSync as existsSync7, renameSync, rmSync, writeFileSync as writeFileSync3 } from "node:fs";
import { dirname as dirname4, join as join6, resolve as resolve5 } from "node:path";
var scopes = ["cwd", "bot", "repo"];
var skillName = /^[^\s./\\:*?"<>|\x00-\x1f][^/\\:*?"<>|\x00-\x1f]*$/u;
function parseConfig(file) {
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
  function route(value, key) {
    const entry = object(value, key);
    if (typeof entry.cli !== "string" || !entry.cli.trim()) invalid(key, 'missing "cli"');
    for (const [name, field] of Object.entries(entry)) {
      if (name === "fallback") {
        if (!Array.isArray(field)) invalid(`${key}.fallback`, "expected an array");
        field.forEach((item, i) => route(item, `${key}.fallback[${i}]`));
      } else if (!["cli", "provider", "model", "thinking"].includes(name)) {
        invalid(`${key}.${name}`, "unknown route setting");
      } else if (field !== null && typeof field !== "string") invalid(`${key}.${name}`, "expected a string");
    }
    return entry;
  }
  const { $schema, extends: parents, routes, bots, teams, defaults, trustedRoots: trustedRoots2, ...flat } = object(readJsoncFile(file), "root");
  if ($schema !== void 0 && typeof $schema !== "string") invalid("$schema", "expected a string");
  const doc = {};
  if (trustedRoots2 !== void 0) {
    if (!Array.isArray(trustedRoots2) || trustedRoots2.some(
      (root2) => typeof root2 !== "string" || !root2.trim() || root2 !== root2.trim() || root2.includes("\0")
    )) invalid("trustedRoots", "expected a list of non-empty directory paths");
    doc.trustedRoots = trustedRoots2;
  }
  if (Object.hasOwn(flat, "trust")) invalid("trust", "use defaults.trust");
  if (parents !== void 0) {
    for (const path2 of Array.isArray(parents) ? parents : [parents]) {
      if (typeof path2 !== "string" || !path2.trim()) invalid("extends", "expected non-empty file paths");
    }
    doc.extends = parents;
  }
  if (routes !== void 0) {
    doc.routes = Object.fromEntries(Object.entries(object(routes, "routes")).map(([key, value]) => [key, route(value, `routes.${key}`)]));
  }
  const legacyDefaults = Object.keys(flat).length > 0;
  if (legacyDefaults && defaults !== void 0) invalid("defaults", "move top-level context and skills into defaults");
  if (legacyDefaults) doc.defaults = settings(flat, "");
  if (defaults !== void 0) doc.defaults = settings(object(defaults, "defaults"), "defaults.");
  if (bots !== void 0) {
    doc.bots = Object.fromEntries(Object.entries(object(bots, "bots")).map(([key, value]) => {
      const field = `bots.${key}`;
      const entry = object(value, field);
      if (Object.hasOwn(entry, "cli")) return [key, { route: route(entry, field) }];
      const { route: binding, ...rest } = entry;
      const override = settings(rest, `${field}.`);
      if (binding !== void 0) override.route = route(binding, `${field}.route`);
      return [key, override];
    }));
  }
  if (teams !== void 0) {
    const name = /^[a-z0-9][a-z0-9_-]*$/;
    doc.teams = Object.fromEntries(Object.entries(object(teams, "teams")).map(([team, value]) => {
      const prefix = `teams.${team}`;
      const section = object(value, prefix);
      if (!name.test(team) || Object.keys(section).some((k) => k !== "roles")) invalid(prefix, "expected a team name and roles");
      const roles = Object.entries(object(section.roles, prefix + ".roles")).map(([key, raw]) => {
        const field = `${prefix}.roles.${key}`;
        if (!name.test(key)) invalid(field, "invalid role name");
        const { bot, route: binding, ...rest } = object(raw, field);
        const override = settings(rest, field + ".");
        if (bot !== void 0) {
          if (typeof bot !== "string" || !bot.trim()) invalid(field, "expected a bot reference");
          override.bot = bot;
        }
        if (binding !== void 0) override.route = route(binding, field + ".route");
        return [key, override];
      });
      return [team, { roles: Object.fromEntries(roles) }];
    }));
  }
  return { doc, legacyDefaults };
}
function collect(file, doc, layers, visiting = /* @__PURE__ */ new Set()) {
  if (visiting.has(file)) throw new Error(`Circular "extends" detected in config: ${file}`);
  visiting.add(file);
  const parents = doc.extends ?? [];
  for (const spec of Array.isArray(parents) ? parents : [parents]) {
    const path2 = resolve5(dirname4(file), expandTilde(spec.trim()));
    if (!existsSync7(path2)) throw new Error(`Config file not found: ${path2} (extended by ${file})`);
    collect(path2, parseConfig(path2).doc, layers, visiting);
  }
  visiting.delete(file);
  layers.push({ ...doc, file });
}
function loadConfig(homeOpts) {
  const { localConfigFile: file, routingFile } = resolveBotsPaths(homeOpts);
  const local = existsSync7(file) ? parseConfig(file) : null;
  const doc = local?.doc;
  const hasRouting = doc?.extends !== void 0 || doc?.routes !== void 0 || Object.values(doc?.bots ?? {}).some((bot) => bot.route);
  const legacy = existsSync7(routingFile) ? hasRouting ? "ignored" : "active" : null;
  const layers = [];
  if (legacy === "active") collect(routingFile, parseConfig(routingFile).doc, layers);
  if (doc) collect(file, doc, layers);
  return { file, layers, legacy, legacyDefaults: !!local?.legacyDefaults };
}
function roleOverrides(config, { team, role }) {
  return config.layers.flatMap((layer) => {
    const entry = layer.teams?.[team]?.roles?.[role];
    return entry ? [{ entry, file: layer.file, key: `teams.${team}.roles.${role}` }] : [];
  });
}
function trustedRoots(config) {
  const layer = [...config.layers].reverse().find((layer2) => layer2.trustedRoots !== void 0);
  return {
    file: layer?.file,
    paths: layer?.trustedRoots?.map((root2) => resolve5(dirname4(layer.file), expandTilde(root2))) ?? []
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
  return { chain: config.layers.map((layer) => layer.file), context, skills, trust, trustedRoots: roots.paths, sources };
}
function migrateConfig(paths) {
  const config = loadConfig(paths.home);
  if (config.legacy !== "active" && !config.legacyDefaults) return null;
  const file = paths.localConfigFile;
  const local = config.layers.find((layer) => layer.file === file);
  const legacy = config.legacy === "active" ? config.layers.find((layer) => layer.file === paths.routingFile) : void 0;
  const bots = { ...legacy?.bots };
  for (const [name, value] of Object.entries(local?.bots ?? {})) {
    bots[name] = { ...bots[name], ...value };
  }
  const output = {
    extends: legacy?.extends ?? local?.extends,
    routes: legacy ? legacy.routes ?? {} : local?.routes,
    trustedRoots: local?.trustedRoots ?? legacy?.trustedRoots,
    defaults: local?.defaults,
    teams: local?.teams,
    bots
  };
  const data = JSON.stringify({ $schema: "./runtime/schemas/config.schema.json", ...output }, null, 2);
  const id = randomUUID2();
  const backup = existsSync7(file) ? join6(paths.runtimeDir, `config-${id}.local.jsonc`) : null;
  if (backup) copyFileSync2(file, backup);
  const temp = `${file}.${id}`;
  try {
    writeFileSync3(temp, `${data}
`, { flag: "wx", mode: 384 });
    renameSync(temp, file);
  } finally {
    rmSync(temp, { force: true });
  }
  return backup;
}

// src/core/project-trust.ts
import { realpathSync as realpathSync3, statSync as statSync4 } from "node:fs";
import { isAbsolute as isAbsolute5, relative as relative3, sep } from "node:path";
function canonicalDirectory(path2) {
  try {
    const real = realpathSync3.native(path2);
    return statSync4(real).isDirectory() ? real : null;
  } catch {
    return null;
  }
}
function matchRoot(cwd, roots) {
  if (!roots.length) return null;
  const target = canonicalDirectory(cwd);
  if (!target) return null;
  for (const path2 of roots) {
    const root2 = canonicalDirectory(path2);
    if (!root2) continue;
    const rel = relative3(root2, target);
    if (!isAbsolute5(rel) && rel !== ".." && !rel.startsWith(".." + sep)) return root2;
  }
  return null;
}
function supportsProjectTrust(adapter) {
  return adapter.capabilities.includes("project-trust");
}
function resolveProjectTrust(adapter, cwd, requested = "inherit", roots = []) {
  const matchedRoot = requested === "inherit" ? matchRoot(cwd, roots) : null;
  const supported = supportsProjectTrust(adapter);
  const decision = matchedRoot ? "always" : requested;
  if (!supported && decision !== "inherit") {
    const reason = `Adapter "${adapter.name}" does not support per-launch project trust`;
    if (decision === "never") throw new Error(`${reason}. Cannot enforce trust=never.`);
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
var SESSION_RULES_PATH = join7(ASSETS_DIR, "session-rules.md");
function readSessionRules() {
  const rules = readFileSync5(SESSION_RULES_PATH, "utf8").trim();
  if (!rules) throw new Error(`Empty session rules: ${SESSION_RULES_PATH}`);
  return rules;
}
function isDir3(targetPath) {
  return Boolean(targetPath && existsSync8(targetPath) && statSync5(targetPath).isDirectory());
}
function addUnique(list, item) {
  if (item && !list.includes(item)) {
    list.push(item);
  }
}
function hasSkillFile(directory) {
  return statSync5(join7(directory, "SKILL.md"), { throwIfNoEntry: false })?.isFile() ?? false;
}
function addSkills(paths, missing, roots, selection = true) {
  if (!selection) return;
  if (selection === true) {
    for (const root2 of roots) addUnique(existsSync8(root2) ? paths : missing, root2);
    return;
  }
  const pending = new Set(selection);
  for (const root2 of roots) {
    if (pending.size === 0) break;
    const directory = basename4(root2) === "SKILL.md" ? dirname5(root2) : root2;
    if (hasSkillFile(directory)) {
      if (pending.delete(basename4(directory))) addUnique(paths, root2);
      continue;
    }
    for (const name of pending) {
      const dir = join7(root2, name);
      if (hasSkillFile(dir)) {
        addUnique(paths, dir);
        pending.delete(name);
      }
    }
  }
  for (const name of pending) addUnique(missing, roots.length ? join7(roots[0], name) : name);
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
    const dir = repoContext.skillsDir ?? join7(repoContext.dir, "skills");
    addSkills(skillPaths, missingSkillPaths, [dir], settings.skills?.repo);
  }
  if (cwd) {
    const selection = settings.skills?.cwd ?? (bot.inheritCwdContext && !isInsideBotsHome(cwd, bot.home));
    const dir = join7(cwd, ".agents", "skills");
    if (selection && (Array.isArray(selection) || isDir3(dir))) {
      addSkills(skillPaths, missingSkillPaths, [dir], selection);
    }
  }
  return { promptFiles, skillPaths, missingSkillPaths };
}
function planSinglePromptFile(bot, promptFiles, homeOpts) {
  if (promptFiles.length === 0) {
    return { path: null, composed: null };
  }
  if (promptFiles.length === 1) {
    return { path: promptFiles[0].path, composed: null };
  }
  const paths = resolveBotsPaths(homeOpts);
  const hash = createHash("sha256").update(promptFiles.map((f) => f.path).join("\n")).digest("hex").slice(0, 12);
  const outPath = join7(paths.composedDir, `composed-${bot.name}-${hash}.md`);
  return {
    path: outPath,
    composed: {
      outputPath: outPath,
      sources: promptFiles
    }
  };
}
async function buildCliCommand(bot, route, options = {}) {
  const { home, metaDir } = resolveBotsPaths(options.homeOpts ?? bot.home);
  const { adapter } = await new AdapterRegistry(metaDir).load(route.cli);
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
  const command = await adapter.build({
    hasTaskEnvelope,
    sessionRules,
    trust: trust.effective,
    team: options.team,
    bot: { ...bot, inheritCwdContext: settings.context?.cwd ?? bot.inheritCwdContext },
    route,
    mode: options.mode ?? bot.mode,
    cwd,
    repoContext,
    sessionsDir: options.sessionsDir ?? bot.sessionsDir,
    ephemeral: Boolean(options.ephemeral),
    context,
    planSinglePromptFile: () => planSinglePromptFile(bot, context.promptFiles, home)
  });
  if (!Array.isArray(command?.args) || !command.args.every((arg) => typeof arg === "string")) {
    throw new Error(`Adapter "${route.cli}" must return args: string[].`);
  }
  const composed = command.composedPrompt;
  const passesFile = (path2) => command.args.some((arg) => arg === path2 || arg.endsWith("=" + path2));
  const carriesRules = passesFile(SESSION_RULES_PATH) || command.args.some((arg) => arg.includes(sessionRules)) || composed?.sources.some((src) => src.path === SESSION_RULES_PATH) && passesFile(composed.outputPath);
  if (!carriesRules && !hasTaskEnvelope) {
    throw new Error(`Adapter "${route.cli}" must pass the session rules via prompt files or sessionRules for interactive launches. See the adapter guide.`);
  }
  return {
    trust,
    cmd: adapter.binary,
    args: command.args,
    needsSessionDir: Boolean(command.sessionsDir && !options.ephemeral),
    sessionsDir: command.sessionsDir ?? null,
    composedPrompt: command.composedPrompt ?? null,
    inlinePromptFiles: (command.inlinePromptFiles ?? []).filter((file) => file.layer !== "session"),
    inlineSessionRules: carriesRules ? void 0 : sessionRules,
    notes: [...command.notes ?? [], ...trust.warning ? [trust.warning] : []],
    context
  };
}

// src/core/teams.ts
import { randomUUID as randomUUID3 } from "node:crypto";
import { existsSync as existsSync9, mkdirSync as mkdirSync3, readdirSync as readdirSync4, statSync as statSync6, writeFileSync as writeFileSync4 } from "node:fs";
import { join as join8 } from "node:path";
function checkName(name, kind) {
  if (typeof name !== "string" || !/^[a-z0-9][a-z0-9_-]*$/.test(name)) {
    throw new Error(`Invalid ${kind} name: ${String(name)}`);
  }
}
function fields(raw, where, allowed) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error(`${where}: expected an object`);
  const extra = allowed && Object.keys(raw).find((k) => !allowed.includes(k));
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
    if (!existsSync9(dir)) continue;
    for (const item of readdirSync4(dir, { withFileTypes: true })) {
      if (item.isDirectory() && !item.name.startsWith(".") && existsSync9(join8(dir, item.name, "team.jsonc"))) {
        result.add(item.name);
      }
    }
  }
  return [...result].sort();
}
function loadTeam(paths, name, config = loadConfig(paths.home)) {
  checkName(name, "team");
  const source = existsSync9(join8(root(paths, "local"), name, "team.jsonc")) ? "local" : "shared";
  const dir = join8(root(paths, source), name);
  const file = join8(dir, "team.jsonc");
  if (!existsSync9(file)) throw new Error(`Unknown team "${name}". Run bots team ls.`);
  const raw = fields(readJsoncFile(file), file, ["$schema", "description", "leader", "roles"]);
  const { leader, description = "" } = raw;
  checkName(leader, "leader");
  if (typeof description !== "string") throw new Error(`${file}: invalid description`);
  const definitions = fields(raw.roles, `${file} roles`);
  if (!Object.hasOwn(definitions, leader)) throw new Error(`${file}: unknown leader "${leader}"`);
  const roles = /* @__PURE__ */ Object.create(null);
  for (const layer of config.layers) {
    for (const key of Object.keys(layer.teams?.[name]?.roles ?? {})) {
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
    const spawn = names(spec.spawn, where + ".spawn");
    if (spawn.length && member.spawn === "forbidden") throw new Error(`${where}: spawn forbidden for ${bot}`);
    for (const child of spawn) {
      if (!Object.hasOwn(definitions, child)) throw new Error(`${where}: unknown child role ${child}`);
    }
    const skills = names(spec.skills, where + ".skills");
    for (const skill of skills) {
      const path2 = join8(dir, "skills", skill, "SKILL.md");
      if (!statSync6(path2, { throwIfNoEntry: false })?.isFile()) throw new Error(`${where}: missing ${path2}`);
    }
    roles[role] = { bot, mode, spawn, skills };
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
  const runId = inherited ? process.env.BOTS_TEAM_RUN_ID : randomUUID3();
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
    if (existsSync9(shared)) promptFiles.push({ layer, label, path: shared });
    if (existsSync9(local)) promptFiles.push({ layer: `${layer}-local`, label: `${label} local`, path: local });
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
  mkdirSync3(base, { recursive: true });
  mkdirSync3(dir);
  const config = { $schema: "../../runtime/schemas/team.schema.json", leader: "leader", roles: { leader: { bot, spawn: [], skills: [] } } };
  writeFileSync4(join8(dir, "team.jsonc"), JSON.stringify(config, null, 2) + "\n");
  writeFileSync4(join8(dir, "AGENTS.md"), `# ${name}

Follow the target project's instructions and the assigned role.
`);
  mkdirSync3(join8(dir, "roles/leader"), { recursive: true });
  writeFileSync4(join8(dir, "roles/leader/AGENTS.md"), "# Leader\n\nCoordinate this team's work and verify the result.\n");
  mkdirSync3(join8(dir, "skills"));
  return dir;
}

// src/core/routing.ts
function normalizeProvider(provider) {
  if (!provider || typeof provider !== "string") return null;
  const trimmed = provider.trim();
  if (!trimmed || trimmed === "default" || trimmed === "\u9ED8\u8BA4") return null;
  return trimmed;
}
function normalizeEntry(entry, label) {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
    throw new Error(`Invalid route entry (${label}): expected an object.`);
  }
  const obj = entry;
  if (typeof obj.cli !== "string" || !obj.cli.trim()) {
    throw new Error(`Invalid route entry (${label}): missing "cli".`);
  }
  return {
    cli: obj.cli.trim(),
    provider: normalizeProvider(obj.provider),
    model: typeof obj.model === "string" && obj.model.trim() ? obj.model.trim() : null,
    thinking: typeof obj.thinking === "string" && obj.thinking.trim() ? obj.thinking.trim() : null,
    fallback: Array.isArray(obj.fallback) ? obj.fallback.map((fb, idx) => normalizeEntry(fb, `${label}.fallback[${idx}]`)) : []
  };
}
function configuredClis(routing) {
  const names2 = /* @__PURE__ */ new Set();
  function visit2(entry) {
    names2.add(entry.cli);
    entry.fallback.forEach(visit2);
  }
  for (const section of ["routes", "bots", "roles"]) {
    for (const [key, value] of Object.entries(routing[section])) {
      visit2(normalizeEntry(value, `${section}.${key}`));
    }
  }
  return names2;
}
function loadModelRouting(homeOpts, config = loadConfig(homeOpts)) {
  const routes = /* @__PURE__ */ Object.create(null);
  const bots = /* @__PURE__ */ Object.create(null);
  const roles = /* @__PURE__ */ Object.create(null);
  const sources = {};
  for (const layer of config.layers) {
    for (const [team, section] of Object.entries(layer.teams ?? {})) {
      for (const [role, entry] of Object.entries(section.roles)) {
        if (!entry.route) continue;
        const key = `teams.${team}.roles.${role}`;
        roles[key] = entry.route;
        sources[key] = layer.file;
      }
    }
    for (const [name, entry] of Object.entries(layer.routes ?? {})) {
      routes[name] = entry;
      sources[`routes.${name}`] = layer.file;
    }
    for (const [name, entry] of Object.entries(layer.bots ?? {})) {
      if (!entry.route) continue;
      bots[name] = entry.route;
      sources[`bots.${name}`] = layer.file;
    }
  }
  return { file: config.file, chain: config.layers.map((layer) => layer.file), routes, bots, roles, sources };
}
function resolveRoute({
  botName,
  role,
  botRef,
  config,
  taskType,
  overrides = {},
  fallbackIndex = null,
  homeOpts,
  fallbackHomeOpts = null
}) {
  const hasFullExplicit = Boolean(overrides.cli && overrides.model);
  let base;
  let matchedBy = "explicit";
  let routingFile = null;
  if (!hasFullExplicit) {
    let routing = loadModelRouting(homeOpts, config);
    const roleKey = role && `teams.${role.team}.roles.${role.role}`;
    const roleRoute = roleKey && routing.roles[roleKey];
    if (!roleRoute && fallbackHomeOpts && !Object.keys(routing.routes).length && !Object.keys(routing.bots).length) {
      routing = loadModelRouting(fallbackHomeOpts);
    }
    const key = botRef && routing.bots[botRef] ? botRef : botName;
    if (roleKey && roleRoute) {
      matchedBy = roleKey;
      base = normalizeEntry(roleRoute, matchedBy);
    } else if (key && routing.bots[key]) {
      matchedBy = `bots.${key}`;
      base = normalizeEntry(routing.bots[key], matchedBy);
    } else if (taskType && routing.routes[taskType]) {
      matchedBy = `routes.${taskType}`;
      base = normalizeEntry(routing.routes[taskType], matchedBy);
    } else {
      const available = Object.keys(routing.routes).join(", ") || "(none)";
      throw new Error(
        `No route found for bot="${botName ?? ""}" taskType="${taskType ?? ""}" in ${routing.file}. Available task types: ${available}`
      );
    }
    routingFile = routing.sources[matchedBy];
    if (fallbackIndex !== null && fallbackIndex !== void 0) {
      const idx = Number(fallbackIndex);
      if (!Number.isInteger(idx) || idx < 0 || idx >= base.fallback.length) {
        throw new Error(
          `Fallback index ${fallbackIndex} out of range for ${matchedBy} (available: ${base.fallback.length}).`
        );
      }
      base = base.fallback[idx];
      matchedBy = `${matchedBy}.fallback[${idx}]`;
    }
  } else {
    base = {
      cli: overrides.cli,
      provider: null,
      model: overrides.model,
      thinking: null,
      fallback: []
    };
  }
  const cli = overrides.cli ?? base.cli;
  const cliChanged = Boolean(overrides.cli && overrides.cli !== base.cli);
  return {
    cli,
    provider: overrides.provider !== void 0 ? normalizeProvider(overrides.provider) : cliChanged ? null : base.provider,
    model: overrides.model ?? (cliChanged ? null : base.model),
    thinking: overrides.thinking ?? base.thinking,
    fallback: base.fallback ?? [],
    matchedBy,
    routingFile
  };
}

// src/core/global-install.ts
import { createHash as createHash2, randomUUID as randomUUID4 } from "node:crypto";
import {
  chmodSync,
  existsSync as existsSync10,
  lstatSync as lstatSync2,
  mkdirSync as mkdirSync4,
  readFileSync as readFileSync6,
  readdirSync as readdirSync5,
  readlinkSync,
  realpathSync as realpathSync4,
  renameSync as renameSync2,
  rmdirSync,
  rmSync as rmSync2,
  statSync as statSync7,
  symlinkSync,
  unlinkSync as unlinkSync2,
  writeFileSync as writeFileSync5
} from "node:fs";
import { homedir as homedir3 } from "node:os";
import { basename as basename5, dirname as dirname6, join as join9, relative as relative4, resolve as resolve6, sep as sep2, win32 } from "node:path";
var GLOBAL_PRODUCT = "herdr-bots";
var GLOBAL_SCHEMA_VERSION = 1;
var WINDOWS_LAUNCHER_HELPER = "herdr-bots-launcher.ps1";
function slash(value) {
  return value.replace(/\\/g, "/");
}
function platformHomeFromEnv(env = process.env, platform = process.platform) {
  if (platform === "win32") {
    const fromEnv2 = env.USERPROFILE?.trim() || env.HOME?.trim();
    return fromEnv2 ? resolve6(fromEnv2) : homedir3();
  }
  const fromEnv = env.HOME?.trim();
  return fromEnv ? resolve6(fromEnv) : homedir3();
}
function dataRootFor(home, platform) {
  if (platform === "win32") return resolve6(home, "AppData", "Local", "herdr-bots", "global");
  if (platform === "darwin") return resolve6(home, "Library", "Application Support", "herdr-bots", "global");
  return resolve6(home, ".local", "share", "herdr-bots", "global");
}
function resolveGlobalLayout(options = {}) {
  const env = options.env ?? process.env;
  const platform = options.platform ?? process.platform;
  const cwd = options.cwd ?? process.cwd();
  const home = resolve6(options.home ?? platformHomeFromEnv(env, platform));
  const installRoot = dataRootFor(home, platform);
  const explicitBin = options.binDir?.trim() || env.HERDR_BOTS_BIN_DIR?.trim();
  const binDir = explicitBin ? resolve6(cwd, explicitBin) : resolve6(home, ".local", "bin");
  return {
    home,
    installRoot,
    manifestFile: join9(installRoot, "manifest.json"),
    cliPath: join9(installRoot, "scripts", "bots.mjs"),
    binDir
  };
}
function sha256(data) {
  return createHash2("sha256").update(data).digest("hex");
}
function fileHash(filePath) {
  return sha256(readFileSync6(filePath));
}
function shellQuote(value) {
  if (/^[a-zA-Z0-9_./:=+-]+$/.test(value)) return value;
  return `'${value.replace(/'/g, "'\\''")}'`;
}
function launcherMarker(nodePath, cliPath) {
  return `HERDR_BOTS_ARGS_${sha256(`${nodePath}\0${cliPath}`).slice(0, 16)}`;
}
function buildLauncherContent(nodePath, cliPath) {
  return `#!/bin/sh
exec ${shellQuote(nodePath)} ${shellQuote(cliPath)} "$@"
`;
}
function buildCmdLauncherBody(marker) {
  const powershell = `"%SystemRoot%\\System32\\WindowsPowerShell\\v1.0\\powershell.exe"`;
  const args = `-NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "%~dp0${WINDOWS_LAUNCHER_HELPER}" ${marker} %*`;
  return `${powershell} ${args} & exit /b`;
}
function buildCmdLauncherContent(nodePath, cliPath) {
  const marker = launcherMarker(nodePath, cliPath);
  return `@echo off\r
setlocal DisableDelayedExpansion\r
${buildCmdLauncherBody(marker)}\r
`;
}
function buildCmdLauncherHelperContent(nodePath, cliPath) {
  const marker = launcherMarker(nodePath, cliPath);
  const nodeEncoded = Buffer.from(nodePath, "utf8").toString("base64");
  const cliEncoded = Buffer.from(cliPath, "utf8").toString("base64");
  const lines = [
    "$ErrorActionPreference = 'Stop'",
    `$node = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${nodeEncoded}'))`,
    `$cli = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${cliEncoded}'))`,
    `$marker = '${marker}'`,
    "$commandLine = [Environment]::CommandLine",
    "$index = $commandLine.IndexOf($marker, [StringComparison]::Ordinal)",
    "if ($index -lt 0) { [Console]::Error.WriteLine('herdr-bots launcher: missing argument marker'); exit 1 }",
    "$rest = $commandLine.Substring($index + $marker.Length)",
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
  const files = [{ name: "bots", content: buildLauncherContent(nodePath, cliPath) }];
  if (platform === "win32") {
    files.push({ name: "bots.cmd", content: buildCmdLauncherContent(nodePath, cliPath) });
    files.push({
      name: WINDOWS_LAUNCHER_HELPER,
      content: buildCmdLauncherHelperContent(nodePath, cliPath),
      internal: true
    });
  }
  return files;
}
function atomicWrite(filePath, content, mode = 420) {
  mkdirSync4(dirname6(filePath), { recursive: true });
  const temp = `${filePath}.${randomUUID4()}.tmp`;
  try {
    writeFileSync5(temp, content, { mode, flag: "wx" });
    if (process.platform !== "win32") chmodSync(temp, mode);
    renameSync2(temp, filePath);
  } finally {
    rmSync2(temp, { force: true });
  }
}
var MutationTransaction = class {
  snapshots = /* @__PURE__ */ new Map();
  track(filePath) {
    const key = resolve6(filePath);
    if (this.snapshots.has(key)) return;
    const stat = lstatSync2(key, { throwIfNoEntry: false });
    if (!stat) {
      this.snapshots.set(key, { kind: "missing" });
      return;
    }
    if (stat.isSymbolicLink()) {
      this.snapshots.set(key, { kind: "symlink", target: readlinkSync(key) });
      return;
    }
    if (stat.isFile()) {
      this.snapshots.set(key, { kind: "file", content: readFileSync6(key), mode: stat.mode & 511 });
      return;
    }
    this.snapshots.set(key, { kind: "missing" });
  }
  rollback() {
    const errors = [];
    for (const [key, snapshot] of [...this.snapshots.entries()].reverse()) {
      try {
        const stat = lstatSync2(key, { throwIfNoEntry: false });
        if (snapshot.kind === "missing") {
          if (!stat) continue;
          if (stat.isDirectory()) {
            errors.push(`${key}: unexpected directory at managed file path`);
            continue;
          }
          rmSync2(key, { force: true });
          continue;
        }
        if (stat?.isDirectory()) {
          errors.push(`${key}: unexpected directory at managed file path`);
          continue;
        }
        if (snapshot.kind === "file") {
          const mode = snapshot.mode ?? 420;
          if (stat?.isFile() && readFileSync6(key).equals(snapshot.content)) {
            if ((stat.mode & 511) !== mode) chmodSync(key, mode);
            continue;
          }
          mkdirSync4(dirname6(key), { recursive: true });
          atomicWrite(key, snapshot.content, mode);
          continue;
        }
        if (stat?.isSymbolicLink() && readlinkSync(key) === snapshot.target) continue;
        mkdirSync4(dirname6(key), { recursive: true });
        const temp = `${key}.${randomUUID4()}.restore.tmp`;
        try {
          symlinkSync(snapshot.target, temp);
          renameSync2(temp, key);
        } finally {
          rmSync2(temp, { force: true });
        }
      } catch (err) {
        errors.push(`${key}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    return errors;
  }
};
function errorWithRollback(err, rollbackErrors) {
  const message = err instanceof Error ? err.message : String(err);
  return new Error(
    rollbackErrors.length ? `${message}
Rollback incomplete: ${rollbackErrors.join("; ")}` : message
  );
}
function isKnownOldOfficialLink(linkPath) {
  try {
    if (!lstatSync2(linkPath).isSymbolicLink()) return false;
    const raw = readlinkSync(linkPath);
    const target = slash(resolve6(dirname6(linkPath), raw)).toLowerCase();
    return /(?:^|\/)herdr-bots\/scripts\/bots\.mjs$/.test(target);
  } catch {
    return false;
  }
}
function validateManifest(raw, file) {
  const fail = (reason) => {
    throw new Error(`Invalid install manifest ${file}: ${reason}`);
  };
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) fail("expected an object");
  const data = raw;
  if (data.product !== GLOBAL_PRODUCT) fail("unexpected product ownership");
  if (data.schemaVersion !== GLOBAL_SCHEMA_VERSION) fail("unsupported schema version");
  if (typeof data.version !== "string" || typeof data.sourceSkillDir !== "string" || typeof data.updatedAt !== "string" || typeof data.platform !== "string") fail("missing metadata");
  const files = data.files;
  if (!files || typeof files !== "object" || Array.isArray(files) || Object.entries(files).some(
    ([rel, value]) => typeof value !== "string" || !rel || rel.startsWith("/") || rel.includes("\\") || rel.split("/").some((segment) => !segment || segment === "." || segment === ".." || segment.includes(":"))
  )) fail("invalid files list");
  const bins = data.bins;
  if (!bins || typeof bins !== "object" || Array.isArray(bins)) fail("invalid bins list");
  for (const [dir, record] of Object.entries(bins)) {
    if (!dir || !record || typeof record !== "object" || Array.isArray(record)) fail("invalid bin record");
    const entries = record.entries;
    if (!Array.isArray(entries)) fail("invalid bin entries");
    for (const entry of entries) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) fail("invalid entry");
      const item = entry;
      if (typeof item.name !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(item.name) || typeof item.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(item.sha256)) fail("invalid entry");
    }
  }
  return data;
}
function readGlobalManifest(file) {
  if (!existsSync10(file)) return null;
  if (!statSync7(file).isFile()) throw new Error(`Install manifest is not a file: ${file}`);
  let raw;
  try {
    raw = JSON.parse(readFileSync6(file, "utf8"));
  } catch (err) {
    throw new Error(`Invalid install manifest ${file}: ${err instanceof Error ? err.message : String(err)}`);
  }
  return validateManifest(raw, file);
}
function pruneManagedDirectories(root2, files) {
  const rootAbs = resolve6(root2);
  const dirs = /* @__PURE__ */ new Set([rootAbs]);
  for (const rel of Object.keys(files)) {
    let current = dirname6(join9(rootAbs, ...rel.split("/")));
    while (current !== rootAbs && current.startsWith(rootAbs)) {
      dirs.add(current);
      const parent = dirname6(current);
      if (parent === current) break;
      current = parent;
    }
  }
  const depth = (value) => value.split(/[\\/]+/).filter(Boolean).length;
  const sorted = [...dirs].sort((a, b) => depth(b) - depth(a) || b.length - a.length);
  for (const dir of sorted) {
    try {
      rmdirSync(dir);
    } catch {
    }
  }
}
function uninstallGlobal(options = {}) {
  const env = options.env ?? process.env;
  const platform = options.platform ?? process.platform;
  const cwd = options.cwd ?? process.cwd();
  const layout = resolveGlobalLayout({ ...options, env, platform, cwd });
  const result = {
    status: "nothing",
    binDir: layout.binDir,
    installRoot: layout.installRoot,
    manifestFile: layout.manifestFile,
    removed: [],
    missing: [],
    protected: [],
    installRootRemoved: false,
    notes: []
  };
  if (!existsSync10(layout.manifestFile)) {
    for (const name of ["bots", "bots.cmd"]) {
      const dest = join9(layout.binDir, name);
      if (isKnownOldOfficialLink(dest)) {
        unlinkSync2(dest);
        result.removed.push(dest);
      }
    }
    if (result.removed.length > 0) {
      result.status = "removed";
    } else {
      result.notes.push(`No owned herdr-bots global installation found for ${layout.binDir}.`);
      for (const name of ["bots", "bots.cmd"]) {
        const dest = join9(layout.binDir, name);
        if (lstatSync2(dest, { throwIfNoEntry: false })) {
          result.notes.push(
            `Left unrecognized ${dest} untouched (not verified as owned by herdr-bots). Back up or remove a hand-written launcher manually before reinstalling.`
          );
        }
      }
    }
    return result;
  }
  const manifestStat = lstatSync2(layout.manifestFile);
  if (!manifestStat.isFile()) {
    result.status = "blocked";
    result.protected.push(layout.manifestFile);
    result.notes.push(
      `Install manifest is not a regular file: ${layout.manifestFile}. Inspect and back up ${layout.installRoot} before manual cleanup.`
    );
    return result;
  }
  let manifest;
  try {
    manifest = readGlobalManifest(layout.manifestFile);
  } catch (err) {
    result.status = "blocked";
    result.protected.push(layout.manifestFile);
    result.notes.push(
      `${err instanceof Error ? err.message : String(err)} Inspect and back up ${layout.installRoot} before manual cleanup.`
    );
    return result;
  }
  const binKey = layout.binDir;
  const binRecord = manifest.bins[binKey];
  if (!binRecord) {
    let legacyRemoved = false;
    for (const name of ["bots", "bots.cmd"]) {
      const dest = join9(layout.binDir, name);
      if (isKnownOldOfficialLink(dest)) {
        unlinkSync2(dest);
        result.removed.push(dest);
        legacyRemoved = true;
      } else if (lstatSync2(dest, { throwIfNoEntry: false })) {
        result.notes.push(
          `Left unrecognized ${dest} untouched because it is not recorded as owned. Back up or remove a hand-written launcher manually before reinstalling.`
        );
      }
    }
    if (legacyRemoved) result.status = "removed";
    else result.notes.push(`No owned herdr-bots launchers recorded for ${layout.binDir}.`);
    return result;
  }
  const verifiedEntries = [];
  const verifiedFiles = [];
  for (const entry of binRecord.entries) {
    const dest = join9(layout.binDir, entry.name);
    const stat = lstatSync2(dest, { throwIfNoEntry: false });
    if (!stat) {
      result.missing.push(dest);
      continue;
    }
    if (!stat.isFile() || fileHash(dest) !== entry.sha256) {
      result.protected.push(dest);
      result.notes.push(`Protected modified or foreign launcher: ${dest}`);
    } else {
      verifiedEntries.push(dest);
    }
  }
  for (const [rel, expectedHash] of Object.entries(manifest.files)) {
    const dest = join9(layout.installRoot, ...rel.split("/"));
    const stat = lstatSync2(dest, { throwIfNoEntry: false });
    if (!stat) {
      result.missing.push(dest);
      continue;
    }
    if (!stat.isFile() || fileHash(dest) !== expectedHash) {
      result.protected.push(dest);
      result.notes.push(`Protected modified managed file: ${dest}`);
    } else {
      verifiedFiles.push(dest);
    }
  }
  if (result.protected.length > 0) {
    result.status = "blocked";
    result.notes.push("Uninstall refused without deleting anything. Back up or remove conflicting files manually, then retry.");
    return result;
  }
  const transaction = new MutationTransaction();
  for (const dest of verifiedEntries) transaction.track(dest);
  for (const dest of verifiedFiles) transaction.track(dest);
  transaction.track(layout.manifestFile);
  try {
    for (const dest of verifiedEntries) unlinkSync2(dest);
    result.removed.push(...verifiedEntries);
    const remainingBins = { ...manifest.bins };
    delete remainingBins[binKey];
    if (Object.keys(remainingBins).length > 0) {
      atomicWrite(layout.manifestFile, `${JSON.stringify({ ...manifest, bins: remainingBins }, null, 2)}
`);
      result.status = "removed";
      return result;
    }
    for (const dest of verifiedFiles) rmSync2(dest, { force: true });
    result.removed.push(...verifiedFiles);
    rmSync2(layout.manifestFile, { force: true });
    result.removed.push(layout.manifestFile);
    pruneManagedDirectories(layout.installRoot, manifest.files);
    result.installRootRemoved = !existsSync10(layout.installRoot);
    if (!result.installRootRemoved) {
      const rootLink = lstatSync2(layout.installRoot, { throwIfNoEntry: false });
      result.notes.push(rootLink?.isSymbolicLink() ? `Kept directory link ${layout.installRoot} in place.` : `Kept unmanaged files or directories in ${layout.installRoot}.`);
    }
    result.status = "removed";
    return result;
  } catch (err) {
    const rollbackErrors = transaction.rollback();
    throw errorWithRollback(err, rollbackErrors);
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
  if (migrate && extendsConfig) throw new Error("Choose either --migrate or --extends.");
  mkdirSync5(paths.botsDir, { recursive: true });
  mkdirSync5(paths.runtimeDir, { recursive: true });
  const requiredIgnoreLines = ["routing.jsonc", "bin/", "runtime/", "bots.local/", "teams.local/", "*.local.*"];
  if (ignoreRepos) {
    requiredIgnoreLines.push("repos/");
  }
  let updatedGitignore = false;
  const existingIgnore = existsSync11(paths.gitignoreFile) ? readFileSync7(paths.gitignoreFile, "utf8") : "";
  const existingLines = new Set(existingIgnore.split(/\r?\n/).map((l) => l.trim()));
  const toAppend = requiredIgnoreLines.filter((line) => !existingLines.has(line));
  if (toAppend.length > 0) {
    const sep3 = existingIgnore.length === 0 || existingIgnore.endsWith("\n") ? "" : "\n";
    writeFileSync6(paths.gitignoreFile, `${existingIgnore}${sep3}${toAppend.join("\n")}
`, "utf8");
    updatedGitignore = true;
  }
  const legacySchema = join10(ASSETS_DIR, "schemas", "routing.schema.json");
  const hasLegacyRouting = existsSync11(paths.routingFile) || existsSync11(join10(paths.metaDir, "routing.example.jsonc"));
  cpSync(join10(ASSETS_DIR, "schemas"), join10(paths.runtimeDir, "schemas"), {
    recursive: true,
    filter: (source) => source !== legacySchema || hasLegacyRouting
  });
  const createdLocalConfig = !existsSync11(paths.localConfigFile);
  const backupFile = migrate ? migrateConfig(paths) : null;
  const createdExample = !existsSync11(paths.configExampleFile);
  if (createdExample) copyFileSync3(paths.packageConfigExample, paths.configExampleFile);
  if (!existsSync11(paths.localConfigFile)) {
    const parent = extendsConfig ?? (existsSync11(paths.routingFile) ? void 0 : "./config.example.jsonc");
    const config = { $schema: "./runtime/schemas/config.schema.json", extends: parent };
    writeFileSync6(paths.localConfigFile, JSON.stringify(config, null, 2) + "\n", { flag: "wx", mode: 384 });
  }
  function scaffold(name) {
    if (existsSync11(join10(paths.botsDir, name))) return false;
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
    configExampleFile: paths.configExampleFile,
    backupFile,
    migratedInstructions: migrate ? migrateBotInstructions(paths) : [],
    localConfigFile: paths.localConfigFile,
    createdLocalConfig,
    createdExample,
    ...withConsole ? { createdConsole } : {},
    createdCoordinator,
    updatedGitignore
  };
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
  const cwd = options.cwd ? resolve7(options.cwd) : team ? callerCwd : bot.dir;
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
  const route = resolveRoute({
    config,
    role: team,
    botRef: ref.raw,
    botName: bot.name,
    taskType: options.taskType ?? bot.taskType,
    overrides: {
      cli: options.cli,
      provider: options.provider,
      model: options.model,
      thinking: options.thinking
    },
    fallbackIndex: options.fallbackIndex ?? null,
    homeOpts: callerPaths.home,
    fallbackHomeOpts: ref.isExternalPeer ? botPaths.home : null
  });
  const sessionsDir = team ? join10(callerPaths.sessionsDir, "teams", team.team, team.runId, team.role) : ref.isExternalPeer ? join10(callerPaths.sessionsDir, `${(ref.peerLabel ?? "peer").replace(/[^a-zA-Z0-9_-]+/g, "_")}--${bot.name}`) : bot.sessionsDir;
  const hasTaskEnvelope = Boolean(options.bg && (options.brief || options.task));
  const cliCommand = await buildCliCommand(bot, route, {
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
  const inheritedPath = process.env.PATH ? process.env.PATH.split(delimiter) : [];
  const childEnvVars = {
    PATH: [callerPaths.runtimeBinDir, ...inheritedPath.filter((p) => p !== callerPaths.runtimeBinDir)].join(delimiter),
    HERDR_BOTS_HOME: callerPaths.home,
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
  const terminalName = options.name ?? (team ? `${team.role}-${team.runId.slice(0, 8)}` : options.scope ? `${bot.name}-${options.scope}` : `bot-${bot.name}`);
  let hcCommand = null;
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
  if (options.bg) {
    const hcArgs = [
      "run",
      "--bg",
      "--name",
      terminalName,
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
    ];
    if (team) hcArgs.push("--label", `team=${team.team}`, "--label", `run=${team.runId}`);
    if (options.scope) {
      hcArgs.push("--label", `scope=${options.scope}`);
    }
    const owner = options.owner ?? process.env.HC_TERMINAL_ID;
    if (owner) {
      hcArgs.push("--label", `owner=${owner}`);
    }
    if (options.asyncDelivery) {
      const files = [...new Set((options.watch ?? []).map((file) => resolve7(callerCwd, file)))];
      for (const file of files) {
        if (existsSync11(file)) throw new Error(`Watch file already exists: ${file}. Use a fresh handoff path.`);
        if (!statSync8(dirname7(file), { throwIfNoEntry: false })?.isDirectory()) {
          throw new Error(`Missing watch directory: ${dirname7(file)}`);
        }
      }
      const labels = ["kind=watcher"];
      if (owner) labels.push(`owner=${owner}`);
      if (options.scope) labels.push(`scope=${options.scope}`);
      if (team) labels.push(`team=${team.team}`, `run=${team.runId}`);
      const notifyOnFailure = !files.length && owner === process.env.HC_TERMINAL_ID ? owner : void 0;
      watcher = { name: `watch-${randomUUID5().slice(0, 12)}`, blockedTimeout, files, labels, notifyOnFailure };
      hcArgs.push("--json", "--label", "delivery=pending");
    }
    hcArgs.push("--");
    if (process.platform === "win32") {
      hcArgs.push(process.execPath, "-e", [
        "Object.assign(process.env, JSON.parse(process.argv[1]));",
        "const result = require('node:child_process').spawnSync(process.argv[2], process.argv.slice(3), {stdio:'inherit'});",
        "if (result.error) throw result.error;",
        "process.exitCode = result.status ?? 1;"
      ].join("\n"), "--", JSON.stringify(childEnvVars));
    } else {
      hcArgs.push("env", ...Object.entries(childEnvVars).map(([k, v]) => `${k}=${v}`));
    }
    hcArgs.push(cliCommand.cmd, ...cliCommand.args);
    hcCommand = { cmd: "hc", args: hcArgs };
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
        parts.push(`ref=${resolve7(options.brief)}`);
      }
      if (owner) {
        parts.push(`reply="hc send ${owner}"`);
      }
      taskEnvelope = `[TASK] ${parts.join(" | ")}`;
    }
  }
  return {
    home: callerPaths.home,
    team,
    config: settings,
    botHome: botPaths.home,
    peerLabel: ref.peerLabel,
    isExternalPeer: ref.isExternalPeer,
    bot,
    route,
    mode,
    cwd,
    repoContext,
    childEnvVars,
    bg: Boolean(options.bg),
    terminalName,
    cliCommand,
    hcCommand,
    taskEnvelope,
    watcher
  };
}
function materializeComposedPrompt(composed) {
  mkdirSync5(dirname7(composed.outputPath), { recursive: true });
  const sections = composed.sources.map((src) => {
    const body = readFileSync7(src.path, "utf8").trim();
    return `<!-- source: ${src.path} -->
## ${src.label}

${body}`;
  });
  writeFileSync6(composed.outputPath, `${sections.join("\n\n---\n\n")}
`, "utf8");
}
function runChecked(cmd, args, opts = {}) {
  const res = spawnSync2(cmd, args, { stdio: "inherit", ...opts });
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
  const entry = options.entryPath ?? realpathSync5(process.argv[1]);
  const files = launcherFiles(platform, nodePath, entry);
  mkdirSync5(binDir, { recursive: true });
  const written = [];
  for (const file of files) {
    const dest = join10(binDir, file.name);
    const temp = `${dest}.${randomUUID5()}.tmp`;
    try {
      writeFileSync6(temp, file.content, { mode: 493, flag: "wx" });
      renameSync3(temp, dest);
    } finally {
      rmSync3(temp, { force: true });
    }
    written.push(dest);
  }
  return written;
}
function executeLaunchPlan(plan) {
  if (process.env.BOTS_CURRENT_TEAM && (!plan.team || plan.team.runId !== process.env.BOTS_TEAM_RUN_ID)) {
    throw new Error("Team sessions may only dispatch allowed members with bots run --role <role>.");
  }
  if (plan.cliCommand.trust.warning) console.error(`Warning: ${plan.cliCommand.trust.warning}`);
  materializeRuntimeCli(resolveBotsPaths(plan.home).runtimeBinDir);
  if (plan.cliCommand.needsSessionDir && plan.cliCommand.sessionsDir) {
    mkdirSync5(plan.cliCommand.sessionsDir, { recursive: true });
  }
  if (plan.cliCommand.composedPrompt) {
    materializeComposedPrompt(plan.cliCommand.composedPrompt);
  }
  const childEnv = {
    ...process.env,
    ...plan.childEnvVars
  };
  if (!plan.bg) {
    const res = spawnSync2(plan.cliCommand.cmd, plan.cliCommand.args, {
      cwd: plan.cwd,
      env: childEnv,
      stdio: "inherit"
    });
    if (res.error) {
      throw new Error(`Failed to launch "${plan.cliCommand.cmd}": ${res.error.message}`);
    }
    return res.status ?? 0;
  }
  if (plan.hcCommand && plan.watcher && plan.taskEnvelope) {
    const launch = spawnSync2("hc", plan.hcCommand.args, { env: childEnv, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
    if (launch.error) throw launch.error;
    if (launch.status !== 0) throw new Error(`Failed to launch ${plan.terminalName}. Check hc ls before retrying.`);
    const target = JSON.parse(launch.stdout).address;
    if (typeof target !== "string" || !target) throw new Error(`Missing hc terminal ID for ${plan.terminalName}`);
    const { name, labels, files, notifyOnFailure, blockedTimeout } = plan.watcher;
    const result = spawnSync2("hc", [
      "run",
      "--bg",
      "--json",
      "--name",
      name,
      ...notifyOnFailure ? ["--no-notify"] : [],
      ...[...labels, `target=${target}`].flatMap((label) => ["--label", label]),
      "--",
      process.execPath,
      join10(ASSETS_DIR, "dispatch-watcher.mjs"),
      target,
      plan.taskEnvelope,
      notifyOnFailure ?? "-",
      `--blocked-timeout=${blockedTimeout}`,
      ...files
    ], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
    if (result.error || result.status !== 0) {
      throw new Error(`Started ${target}, watcher launch failed. Inspect hc get ${target} and hc ls before retrying.`);
    }
    console.log(JSON.stringify({ target, watcher: JSON.parse(result.stdout).address, delivery: "pending", files }));
    return 0;
  }
  if (plan.hcCommand) {
    runChecked(plan.hcCommand.cmd, plan.hcCommand.args, { env: childEnv });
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
  const botDir = join10(baseDir, name);
  if (existsSync11(botDir)) {
    throw new Error(`Bot directory already exists: ${botDir}`);
  }
  if (options.template) {
    const templateDir = join10(paths.templatesDir, options.template);
    if (!existsSync11(templateDir)) {
      throw new Error(
        `Unknown bot template "${options.template}" (looked in ${paths.templatesDir}). Available templates: console, coordinator`
      );
    }
    mkdirSync5(join10(botDir, "skills"), { recursive: true });
    cpSync(templateDir, botDir, { recursive: true });
    return { name, dir: botDir, local: Boolean(options.local), template: options.template };
  }
  const taskType = options.taskType ?? "work";
  const mode = options.mode ?? "rw";
  const spawn = options.spawn ?? "forbidden";
  const description = options.description ?? `${name} bot`;
  mkdirSync5(join10(botDir, "skills"), { recursive: true });
  const configContent = `{
  "$schema": "../../runtime/schemas/bot.schema.json",
  "description": ${JSON.stringify(description)},
  "taskType": ${JSON.stringify(taskType)},
  "mode": ${JSON.stringify(mode)},
  "spawn": ${JSON.stringify(spawn)},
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
  writeFileSync6(join10(botDir, "bot.jsonc"), configContent, "utf8");
  writeFileSync6(join10(botDir, "AGENTS.md"), agentsContent, "utf8");
  return { name, dir: botDir, local: Boolean(options.local), template: null };
}
function commandExists(cmd) {
  const res = spawnSync2(process.platform === "win32" ? "where.exe" : "which", [cmd], { encoding: "utf8" });
  return res.status === 0 ? res.stdout.trim() : null;
}
async function runDoctor(homeOpts) {
  const paths = resolveBotsPaths(homeOpts);
  const checks = [];
  checks.push({
    name: "home",
    ok: existsSync11(paths.metaDir),
    detail: `${paths.home} (resolved by: ${paths.resolvedBy})`
  });
  checks.push({
    name: "gitignore",
    ok: existsSync11(paths.gitignoreFile),
    detail: existsSync11(paths.gitignoreFile) ? paths.gitignoreFile : `missing ${paths.gitignoreFile} (run "bots setup")`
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
    ok: existsSync11(join10(paths.botsCliSkillDir, "SKILL.md")),
    detail: paths.botsCliSkillDir
  });
  let configured = /* @__PURE__ */ new Set();
  try {
    const config = loadConfig(homeOpts);
    const routing = loadModelRouting(homeOpts, config);
    configured = configuredClis(routing);
    for (const root2 of trustedRoots(config).paths) {
      const canonical = canonicalDirectory(root2);
      checks.push({ name: "trustedRoot", ok: !!canonical, detail: canonical ?? `Not an accessible directory: ${root2}` });
    }
    const legacy = config.legacy === "active" || config.legacyDefaults;
    checks.push({
      name: "config",
      ok: config.layers.length > 0,
      detail: config.layers.length ? routing.chain.join(" -> ") : `missing ${config.file} (run "bots setup")`
    });
    if (legacy || config.legacy === "ignored") {
      checks.push({
        name: "migration",
        ok: true,
        detail: legacy ? "Legacy configuration in use. Run bots setup --migrate." : "Both configurations exist. Automatic routing.jsonc loading is ignored in favor of config.local.jsonc."
      });
    }
    checks.push({
      name: "routing",
      ok: configured.size > 0,
      detail: `${Object.keys(routing.routes).length} task routes, ${Object.keys(routing.bots).length} bot routes, ${Object.keys(routing.roles).length} role routes`
    });
  } catch (err) {
    checks.push({ name: "config", ok: false, detail: err instanceof Error ? err.message : String(err) });
  }
  const registry = new AdapterRegistry(paths.metaDir);
  for (const cli of /* @__PURE__ */ new Set([...registry.names, ...configured])) {
    const name = `cli:${cli}`;
    try {
      const { adapter, source } = await registry.load(cli);
      const found = adapter.probe ? await adapter.probe(adapter.binary) : commandExists(adapter.binary);
      const required = configured.has(cli);
      if (required) {
        checks.push({
          name: `trust:${cli}`,
          ok: true,
          detail: supportsProjectTrust(adapter) ? "Per-launch project trust (always, never)" : "Native trust only. Automatic trust may prompt, trust=never is unsupported."
        });
      }
      checks.push({
        name,
        ok: Boolean(found) || !required,
        detail: `${source} (${adapter.binary}): ${found || (required ? "not found" : "not installed, unused")}`
      });
    } catch (err) {
      checks.push({ name, ok: false, detail: err instanceof Error ? err.message : String(err) });
    }
  }
  const bots = listBots(homeOpts);
  for (const bot of bots) {
    const legacy = join10(bot.dir, "memory.local.md");
    if (existsSync11(legacy)) {
      checks.push({ name: `instructions:${bot.name}`, ok: true, detail: bot.memoryFile === legacy ? "Using memory.local.md. Run bots setup --migrate to rename it." : "AGENTS.local.md takes precedence. Check memory.local.md for any remaining notes." });
    }
    const missingSkills = bot.skillPaths.filter((p) => !existsSync11(p));
    checks.push({
      name: `bot:${bot.name}`,
      ok: missingSkills.length === 0,
      detail: missingSkills.length === 0 ? `${bot.source} (${bot.taskType}, ${bot.mode})` : `missing skills: ${missingSkills.join(", ")}`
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
  const peers = loadPeers(homeOpts);
  for (const [alias, target] of Object.entries(peers)) {
    const hasMeta = existsSync11(join10(target, ".herdr-bots"));
    checks.push({
      name: `peer:${alias}`,
      ok: hasMeta,
      detail: hasMeta ? target : `${target} (missing .herdr-bots/)`
    });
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
  program2.command("doctor").description("Verify .herdr-bots/, hc, routing, CLIs, bots, peers, and repos").option("--home <dir>", "Explicit workspace directory").option("-g, --global", "Use the personal workspace ~/.herdr-bots/").option("--json", "Output JSON", false).action(async (opts) => {
    const report = await runDoctor(workspaceHomeOpts(opts));
    if (opts.json) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(`${import_picocolors.default.dim("herdr-bots package:")} ${report.packageRoot}`);
      console.log(`${import_picocolors.default.dim("bots home:")}          ${report.home} (${report.homeResolvedBy})`);
      for (const check of report.checks) {
        const badge = check.ok ? import_picocolors.default.green("[OK]") : import_picocolors.default.red("[FAIL]");
        console.log(`  ${badge} ${check.name}: ${check.detail}`);
      }
    }
    if (!report.ok) {
      process.exitCode = 1;
    }
  });
}

// src/commands/init.ts
var import_picocolors2 = __toESM(require_picocolors(), 1);
function registerInitCommand(program2) {
  program2.command("init <name>").description("Scaffold a new bot under .herdr-bots/bots/ (or bots.local/ with --local)").option("--home <dir>", "Explicit workspace directory").option("-g, --global", "Use the personal workspace ~/.herdr-bots/").option("--local", "Create in ignored bots.local/ instead of tracked bots/", false).option("--template <name>", "Initialize from a built-in template (console or coordinator)").option("--task-type <type>", "Default taskType route key", "work").option("--mode <mode>", "Default permission mode (ro|rw)", "rw").option("--spawn <policy>", "Subagent spawn policy (allowed|forbidden)", "forbidden").option("--description <text>", "Short bot description").action((name, opts) => {
    const created = initBot(name, {
      homeOpts: workspaceHomeOpts(opts),
      local: Boolean(opts.local),
      template: opts.template,
      taskType: opts.taskType,
      mode: opts.mode,
      spawn: opts.spawn,
      description: opts.description,
      callerCwd: process.cwd()
    });
    const tplNote = created.template ? ` from template "${created.template}"` : "";
    console.log(
      `${import_picocolors2.default.green("Created")} ${created.local ? "local" : "shared"} bot "${created.name}"${tplNote} at ${created.dir}`
    );
  });
}

// src/commands/ls.ts
var import_picocolors3 = __toESM(require_picocolors(), 1);
function registerListCommands(program2) {
  addWorkspaceOption(program2.command("ls").alias("list").description("List bots in .herdr-bots/bots/ and bots.local/")).option("--json", "Output JSON", false).action((opts) => {
    const homeOpts = workspaceHomeOpts(opts);
    const bots = listBots(homeOpts);
    const rows = bots.map((bot) => {
      let routeSummary = "(unconfigured)";
      try {
        const route = resolveRoute({ botName: bot.name, taskType: bot.taskType, homeOpts });
        routeSummary = [route.cli, route.provider, route.model].filter(Boolean).join("/");
        if (route.thinking) routeSummary += ` (${route.thinking})`;
      } catch (err) {
        routeSummary = `error: ${err instanceof Error ? err.message.split("\n")[0] : String(err)}`;
      }
      return {
        name: bot.name,
        source: bot.source,
        taskType: bot.taskType,
        mode: bot.mode,
        spawn: bot.spawn,
        route: routeSummary,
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
    const header = ["NAME", "SOURCE", "TASK-TYPE", "MODE", "ROUTE", "DESCRIPTION"];
    const table = [
      header,
      ...rows.map((r) => [r.name, r.source, r.taskType, r.mode, r.route, r.description])
    ];
    const widths = header.map((_, col) => Math.max(...table.map((row) => row[col].length)));
    table.forEach((row, idx) => {
      const line = row.map((cell, col) => cell.padEnd(widths[col])).join("  ").trimEnd();
      console.log(idx === 0 ? import_picocolors3.default.bold(line) : line);
    });
  });
  addWorkspaceOption(program2.command("peers").description("List peer workspace aliases from peers.jsonc / peers.local.jsonc")).option("--json", "Output JSON", false).action((opts) => {
    const peers = loadPeers(workspaceHomeOpts(opts));
    if (opts.json) {
      console.log(JSON.stringify(peers, null, 2));
      return;
    }
    const entries = Object.entries(peers);
    if (entries.length === 0) {
      console.log("No peer aliases configured in .herdr-bots/peers.jsonc or peers.local.jsonc.");
      return;
    }
    for (const [alias, target] of entries) {
      console.log(`${import_picocolors3.default.cyan(alias)} -> ${target}`);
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
var import_picocolors4 = __toESM(require_picocolors(), 1);
function addCommonLaunchOptions(cmd, defaultCwdDesc) {
  return cmd.option("--home <dir>", "Explicit workspace directory").option("-g, --global", "Use the personal workspace ~/.herdr-bots/; run and resolve default to the caller cwd").option("--cwd <dir>", defaultCwdDesc).option("--repo <path>", "Explicit target repository path for repo memory injection").option("--no-repo", "Disable repo memory/skills injection").option("--bg", "Launch managed in background via hc run --bg", false).option("--async", "Deliver [TASK] via a background watcher (requires --bg and --brief or --task)").option("--blocked-timeout <seconds>", "Async startup grace period after a blocked prompt (default: 300)", Number).option(
    "--watch <file>",
    "Notify on the first new handoff file (repeatable, requires --async)",
    (file, files) => [...files, file],
    []
  ).option("--name <name>", "hc terminal name (with --bg)").option("--scope <slug>", "Task scope label (with --bg)").option("--brief <file>", "Brief file path; waits until idle and sends [TASK] (with --bg)").option("--task <text>", "Task summary text for [TASK] envelope (with --bg)").option("--mode <mode>", "Override bot mode (ro|rw)").option("--task-type <type>", "Override taskType for route lookup").option("--cli <name>", "Explicit adapter name (see bots adapters)").option("--provider <name>", "Explicit provider override").option("--model <id>", "Explicit model override").option("--thinking <level>", "Explicit thinking / effort override").option("--fallback [index]", "Use fallback route entry (default index: 0)").option("--ephemeral", "Request a temporary session where supported", false);
}
function buildPlanFromOpts(botRef, opts, fallbackCwd, team) {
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
    taskType: opts.taskType,
    cli: opts.cli,
    provider: opts.provider,
    model: opts.model,
    thinking: opts.thinking,
    fallbackIndex: parseFallbackOption(opts.fallback),
    ephemeral: Boolean(opts.ephemeral)
  });
}
function printLaunchPlan(plan, asJson) {
  if (asJson) {
    console.log(JSON.stringify(plan, null, 2));
    return;
  }
  console.log(`${import_picocolors4.default.dim("home:")}     ${plan.home}`);
  if (plan.team) {
    const { team, role, runId, spawn } = plan.team;
    console.log(`${import_picocolors4.default.dim("team:")}     ${team} / ${role} | run=${runId} | spawn=[${spawn.join(", ")}]`);
  }
  if (plan.isExternalPeer) {
    console.log(`${import_picocolors4.default.dim("peer:")}     ${plan.peerLabel} -> ${plan.botHome}`);
  }
  console.log(`${import_picocolors4.default.dim("bot:")}      ${plan.bot.name} (${plan.bot.source}) -> ${plan.bot.dir}`);
  console.log(
    `${import_picocolors4.default.dim("route:")}    ${plan.route.matchedBy} -> ${plan.route.cli} / ${plan.route.provider ?? "default"} / ${plan.route.model ?? "(default)"} (${plan.route.thinking ?? "-"})`
  );
  if (plan.route.routingFile) console.log(`${import_picocolors4.default.dim("source:")}   ${plan.route.routingFile}`);
  console.log(`${import_picocolors4.default.dim("mode:")}     ${plan.mode} | spawn=${plan.bot.spawn}`);
  console.log(`${import_picocolors4.default.dim("cwd:")}      ${plan.cwd}`);
  const { requested, effective, matchedRoot, supported } = plan.cliCommand.trust;
  const origin = plan.config.sources.trust;
  console.log(`${import_picocolors4.default.dim("trust:")}    ${requested} -> ${effective} (${supported ? "per-launch" : "native only"})` + (matchedRoot ? ` root=${matchedRoot}` : "") + (origin ? ` via ${origin.key} in ${origin.file}` : ""));
  if (plan.repoContext) {
    console.log(
      `${import_picocolors4.default.dim("repo:")}     ${plan.repoContext.repoRoot} -> ${plan.repoContext.dir} (${plan.repoContext.exists ? "found" : "none"})`
    );
  }
  if (plan.cliCommand.context.promptFiles.length > 0) {
    console.log(
      `${import_picocolors4.default.dim("prompts:")}  ${plan.cliCommand.context.promptFiles.map((p) => `[${p.layer}] ${p.path}`).join(", ")}`
    );
  }
  if (plan.cliCommand.context.skillPaths.length > 0) {
    console.log(`${import_picocolors4.default.dim("skills:")}   ${plan.cliCommand.context.skillPaths.join(", ")}`);
  }
  console.log(`${import_picocolors4.default.dim("command:")}  ${formatCommand(plan.cliCommand.cmd, plan.cliCommand.args)}`);
  if (plan.hcCommand) {
    console.log(`${import_picocolors4.default.dim("hc:")}       ${formatCommand(plan.hcCommand.cmd, plan.hcCommand.args)}`);
  }
  if (plan.watcher) {
    console.log(`${import_picocolors4.default.dim("watcher:")}  ${plan.watcher.name} | async delivery | blocked timeout=${plan.watcher.blockedTimeout}s | ${plan.watcher.files.join(" or ") || (plan.watcher.notifyOnFailure ? "delivery errors only" : "delivery only")}`);
  }
  if (plan.taskEnvelope) {
    console.log(`${import_picocolors4.default.dim("envelope:")} ${plan.taskEnvelope}`);
  }
  for (const note of plan.cliCommand.notes) {
    console.log(`${import_picocolors4.default.yellow("note:")}     ${note}`);
  }
}
function registerTeamCommands(program2) {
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
  addCommonLaunchOptions(team.command("resolve <team>").description("Preview the leader or a specific role").option("--role <role>", "Preview this role").option("--json", "Output JSON"), "Target cwd (default: current directory)").action(async (name, opts) => {
    printLaunchPlan(await buildPlanFromOpts(void 0, opts, process.cwd(), name), !!opts.json);
  });
  addCommonLaunchOptions(
    team.command("run <team>").description("Start a new team run at the leader"),
    "Target cwd (default: current directory)"
  ).action(async (name, opts) => {
    process.exitCode = executeLaunchPlan(await buildPlanFromOpts(void 0, opts, process.cwd(), name));
  });
}
function registerRunCommands(program2) {
  registerTeamCommands(program2);
  addCommonLaunchOptions(
    program2.command("resolve [bot-ref]").option("--role <role>", "Preview an allowed child role in the current team").description("Dry-run: show composed cwd+bot+repo context, route, and exact command").option("--json", "Output JSON", false),
    "Working directory for the launched agent (defaults to bot dir)"
  ).action(async (botRef, opts) => {
    const plan = await buildPlanFromOpts(botRef, opts);
    printLaunchPlan(plan, Boolean(opts.json));
  });
  addCommonLaunchOptions(
    program2.command("run [bot-ref]").option("--role <role>", "Launch an allowed child role in the current team").description("Launch a bot interactively or managed in background via hc (--bg)"),
    "Working directory for the launched agent (defaults to bot dir)"
  ).action(async (botRef, opts) => {
    const plan = await buildPlanFromOpts(botRef, opts);
    const exitCode = executeLaunchPlan(plan);
    process.exitCode = exitCode;
  });
  registerShortcut(program2.command("console").description("Start the user-facing Console in the current directory"), "console");
  registerShortcut(program2.command("coord").alias("coordinator").description("Start the project Coordinator in the current directory"), "coordinator");
}
function registerShortcut(command, name) {
  addCommonLaunchOptions(
    command.option("--bot <bot-ref>", `Bot reference (e.g. ${name} or std:${name})`, name).option("--resolve", "Preview launch plan without executing", false).option("--json", "Output JSON (with --resolve)", false),
    "Working directory for the launched agent (defaults to current cwd)"
  ).action(async (opts) => {
    const botRef = opts.bot || name;
    let plan;
    try {
      plan = await buildPlanFromOpts(botRef, opts, process.cwd());
    } catch (err) {
      if (botRef === name && err instanceof Error && err.message.includes(`Unknown bot "${name}"`)) {
        throw new Error(
          `${name === "console" ? "Console" : "Coordinator"} bot not found in this workspace.
Run bots setup --with-${name} or bots init ${name} --template ${name}.`
        );
      }
      throw err;
    }
    if (opts.resolve) return printLaunchPlan(plan, Boolean(opts.json));
    process.exitCode = executeLaunchPlan(plan);
  });
}

// src/commands/setup.ts
var import_picocolors5 = __toESM(require_picocolors(), 1);
function registerSetupCommand(program2) {
  program2.command("setup").description("Initialize self-contained .herdr-bots/ in a workspace (zero global state)").option("--home <dir>", "Target workspace directory (defaults to current cwd)").option("-g, --global", "Use the personal workspace ~/.herdr-bots/").option("--extends <configPath>", "Inherit a config file when creating config.local.jsonc").option("--migrate", "Migrate legacy configuration and bot memory.local.md files with backups", false).option("--ignore-repos", "Add repos/ to .herdr-bots/.gitignore (recommended for public repos)", false).option("--with-console", "Scaffold the user-facing console bot (mode=rw, spawn=allowed)", false).option("--with-coordinator", "Scaffold the project coordinator bot (mode=rw, spawn=allowed)", false).option("--json", "Output JSON", false).action((opts) => {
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
    console.log(`${import_picocolors5.default.green("Initialized")} .herdr-bots/ in: ${result.home}`);
    if (result.updatedGitignore) {
      console.log(`Updated ignore rules: ${result.gitignoreFile}`);
    }
    if (result.backupFile) console.log(`Backed up local settings: ${result.backupFile}`);
    for (const { from, to, backup } of result.migratedInstructions) {
      console.log(`Migrated ${from} -> ${to} (backup: ${backup})`);
    }
    const action = result.createdLocalConfig ? "Created" : result.backupFile ? "Migrated" : "Kept";
    console.log(`${action} local configuration: ${result.localConfigFile}`);
    if (result.createdConsole) {
      console.log(`Created console bot: ${result.botsDir}/console`);
    }
    if (result.createdCoordinator) {
      console.log(`Created root coordinator bot: ${result.botsDir}/coordinator`);
    }
    console.log(import_picocolors5.default.dim("Run bots doctor to check configuration and CLI availability."));
  });
}

// src/commands/uninstall.ts
function registerUninstallCommand(program2) {
  program2.command("uninstall").description("Uninstall user-level herdr-bots launchers and copied CLI assets").option("-g, --global", "Uninstall the global user-level installation").option("--bin-dir <dir>", "Launcher directory (defaults to $HERDR_BOTS_BIN_DIR or ~/.local/bin)").option("--json", "Output JSON", false).action((opts) => {
    if (!opts.global) {
      throw new Error("Pass -g or --global to uninstall the user-level herdr-bots installation.");
    }
    const result = uninstallGlobal({ binDir: opts.binDir });
    if (result.status === "blocked") {
      if (opts.json) console.log(JSON.stringify(result, null, 2));
      for (const note of result.notes) console.error(note);
      for (const path2 of result.protected) console.error(`Protected: ${path2}`);
      process.exitCode = 1;
      return;
    }
    if (opts.json) {
      console.log(JSON.stringify(result, null, 2));
      return;
    }
    if (result.status === "nothing") {
      const notes = result.notes.length ? result.notes : [`No owned herdr-bots installation found in ${result.binDir}.`];
      for (const note of notes) console.log(note);
      return;
    }
    console.log(`Removed herdr-bots global launchers from ${result.binDir}`);
    for (const path2 of result.removed) console.log(`  removed ${path2}`);
    for (const path2 of result.missing) console.log(`  already missing ${path2}`);
    if (result.installRootRemoved) console.log(`Removed copied CLI assets: ${result.installRoot}`);
    else if (result.removed.includes(result.manifestFile)) {
      console.log(`Removed copied CLI assets under ${result.installRoot}.`);
    }
    for (const note of result.notes) console.log(note);
  });
}

// src/commands/index.ts
function registerCommands(program2) {
  registerSetupCommand(program2);
  registerListCommands(program2);
  registerAdaptersCommand(program2);
  registerRunCommands(program2);
  registerInitCommand(program2);
  registerRepoCommand(program2);
  registerMemoryCommand(program2);
  registerDocCommand(program2);
  registerDoctorCommand(program2);
  registerUninstallCommand(program2);
}

// src/core/skill-manual.ts
var adapterGuide = new URL(
  import.meta.url.endsWith(".mjs") ? "../references/how-to-adapt-new-cli.md" : "../../skills/herdr-bots/references/how-to-adapt-new-cli.md",
  import.meta.url
);
var BOTS_SKILL_MANUAL = `# bots manual (herdr-bots)

\`bots\` manages self-contained \`.herdr-bots/\` workspaces, three-layer context composition (\`cwd + bot + repo\`), cross-repo peer bot calls, and local memory for \`herdr-core\` (\`hc\`).

## Running the CLI

From the project root, use \`./.herdr-bots/bin/bots\` after running \`bash .agents/skills/herdr-bots/scripts/install.sh\` (or \`node .agents/skills/herdr-bots/scripts/install.mjs\`), or skip installation with \`node .agents/skills/herdr-bots/scripts/bots.mjs\`. User skill locations and explicit \`-g/--global\` installs copy the bundled CLI into a dedicated user directory and create \`\${HERDR_BOTS_BIN_DIR:-$HOME/.local/bin}/bots\` (plus \`bots.cmd\` on Windows) by default; use \`--bin-dir <dir>\` or \`HERDR_BOTS_BIN_DIR\` to override the launcher directory. The installed global entry keeps working after the source Skill is removed or moved. Rerun the installer from an updated Skill to update the copied CLI; remove it with \`bots uninstall -g\` / \`bots uninstall --global\` or \`install.sh --uninstall --global\` (Node: \`node scripts/install.mjs --uninstall --global\`). Project launchers store a \`.herdr-bots-install.json\` manifest in their launcher directory and global installs store \`manifest.json\` in the dedicated asset directory. Uninstall removes only manifest-verified unmodified launchers and dedicated CLI assets, plus the legacy compatibility exception for global official symlinks pointing at \`herdr-bots/.../scripts/bots.mjs\` (without touching the Skill target); it protects foreign files, modified targets, workspaces, memory, the Skill source and PATH. Installer output prints executable \`node ... --bin-dir ...\` update/uninstall commands with safe quoting, broken down on Windows into interactive cmd, batch \`.cmd\` (literal percent signs doubled as \`%%\`) and PowerShell forms. Ownership is validated first and writes/deletions roll back on mid-operation or verification failure, keeping the prior install usable for a clean retry. Resolve conflicts by backing up or moving the reported file before retrying. Launchers pin the Node executable used at install time; rerun the installer after switching or removing that Node version. Windows creates \`bots\` (POSIX shell shim for Git Bash), \`bots.cmd\` (cmd/PowerShell) and an internal ASCII helper \`herdr-bots-launcher.ps1\` in the same directory targeting the same CLI; \`bots.cmd\` is code-page independent, leaves console code page/environment/cwd unchanged and forwards arguments and exit codes, including self-deleting \`bots uninstall -g\`. Apply the batch \`%%\` form only inside \`.cmd\` files, and save a \`.cmd\` file with non-ASCII paths in cmd's active code page. On platforms without a supported official entry, use the Node installer and do not hand-write launchers.

Inside agents, use \`bots\` directly. \`console\`, \`coord\` and \`run\` prepend the caller\u2019s \`.herdr-bots/runtime/bin/\` to the child\u2019s \`PATH\` and set \`HERDR_BOTS_HOME\`. The shim uses the same Node and CLI across repositories, worktrees and \`hc run --bg\` (on Windows it uses the same code-page-independent \`bots.cmd\` and helper). Previews leave it untouched.

## Global Entry, Personal Workspace and Project Workspace

Three separate choices are involved:
- The **global executable entry** is an optional user command installed by the official installer (for example \`~/.local/bin/bots\`). It only makes the CLI reachable and does not select a workspace.
- The **personal workspace** is \`~/.herdr-bots/\`, selected explicitly with \`-g\` or \`--global\` on home-capable commands: \`setup\`, \`ls\`, \`peers\`, \`adapters\`, \`doctor\`, \`init\`, \`repo\`, \`memory\`, \`doc\`, \`resolve\`, \`run\`, \`console\`, \`coord\` and \`team\` subcommands. It holds independent config, bots, teams, memory, sessions and repo docs.
- A **project workspace** is \`<project>/.herdr-bots/\`, created with \`bots setup\` and optionally linked at \`./.herdr-bots/bin/bots\`.

\`-g/--global\` is mutually exclusive with \`--home\`, and explicit selection overrides \`$HERDR_BOTS_HOME\`. \`bots run <bot> -g\` and \`bots resolve <bot> -g\` default their working directory to the caller\u2019s cwd; \`--cwd <dir>\` overrides it. A personal workspace is not inherited implicitly by ordinary projects under the home directory, and tracked shared-bot writes in \`~/.herdr-bots/\` are permitted only from inside \`~/.herdr-bots/\` (or use \`--local\` for private bots and memory commands for local notes). Other projects under home keep their own workspace and cwd/repo context.

## Workspace Layout (\`.herdr-bots/\`)

Every repository initialized with \`bots setup\` is completely self-contained (zero global config, zero edits to host root \`.gitignore\`):

\`\`\`text
<repo>/.herdr-bots/
\u251C\u2500\u2500 .gitignore              # Self-contained ignore rules: routing.jsonc, bin/, runtime/, bots.local/, teams.local/, *.local.* (+ repos/ if --ignore-repos)
\u251C\u2500\u2500 bin/bots                # Optional project CLI link (ignored)
\u251C\u2500\u2500 adapters/<cli>.mjs      # Shared adapter or ignored <cli>.local.mjs override
\u251C\u2500\u2500 bots/<name>/            # Tracked shared bots (bot.jsonc, AGENTS.md, skills/, optional AGENTS.local.md)
\u251C\u2500\u2500 teams/<name>/           # team.jsonc, AGENTS.md, roles/, skills/ and contracts
\u251C\u2500\u2500 teams.local/<name>/     # Private teams override entire shared teams
\u251C\u2500\u2500 bots.local/<name>/      # Machine-local private bots (ignored; overrides bots/<name>/)
\u251C\u2500\u2500 repos/<repo-path>/      # Cross-session memory & local skills for external target repos (AGENTS.md, skills/)
\u251C\u2500\u2500 peers.jsonc             # Optional tracked peer aliases { "peers": { "coord": "../coordinator-home" } }
\u251C\u2500\u2500 peers.local.jsonc       # Optional machine-local peer aliases (ignored; overrides peers.jsonc)
\u251C\u2500\u2500 config.example.jsonc    # Shared configuration template
\u251C\u2500\u2500 config.local.jsonc      # Ignored routing, defaults and per-bot overrides
\u2514\u2500\u2500 runtime/                # CLI shim, sessions & composed prompt cache (ignored)
\`\`\`

The personal workspace uses the same layout at \`~/.herdr-bots/\`. A global installation keeps its copied CLI outside workspaces (Linux \`~/.local/share/herdr-bots/global\`, macOS \`~/Library/Application Support/herdr-bots/global\`, Windows \`~/AppData/Local/herdr-bots/global\`) with a \`manifest.json\` recording the source Skill path and managed file hashes. Project launcher directories keep \`.herdr-bots-install.json\` with the same ownership data for project-scope uninstall/update.

## Optional repository scripts during setup

The setup agent inspects the workspace root package.json scripts and packageManager or lockfile without executing scripts. Skip projects without a usable script mechanism. Reuse an equivalent entry and give its actual command. For a forwarding script named bots, use npm run bots -- console or pnpm run bots console, yarn run bots console or bun run bots console as appropriate. Append --resolve for a preview. A script already targeting console takes no extra console argument.

Otherwise show the target file, unused name, exact command (for example "bots": "./.herdr-bots/bin/bots") and launch syntax. Ask the user and wait for explicit consent before editing. Preserve conflicting names, hooks and unrelated content. No reply means no edit. The setup CLI stays non-interactive and leaves host manifests and scripts alone.

## Console and Coordinator

Bare bots prints help. Run bots setup --with-console or bots setup --with-coordinator independently or combine the flags. \`-g/--global\` initializes or starts them in the personal workspace. Existing bot directories, personal instructions and session history are preserved. Start a fresh session to load changed instructions. Both shortcuts default to the current directory. Preview with --resolve --json. Pi keeps runtime/sessions/console and runtime/sessions/coordinator separate. Set bots.console.route and bots.coordinator.route in config.local.jsonc for machine preferences.

Console clarifies intent, authority and acceptance criteria. With permission, dispatch directly to one executor, Coordinator or a team leader and yield after queueing. Verify the direct report and return gaps to the same owner. Coordinator reads the target repository rules, selects L0\u2013L3 by risk, executes directly or organizes authorized work. Reply to the verified existing owner with hc send. Never relay the same assignment recursively.

## Teams

A team binds bots to roles. Start at the leader. In a team session check BOTS_CURRENT_TEAM, BOTS_CURRENT_ROLE, BOTS_TEAM_RUN_ID, BOTS_TEAM_DIR and BOTS_TEAM_SPAWN. Only dispatch allowed roles. Preview with the same flags before launching. The caller's teams.<team>.roles.<role> may override bot, route, context and skills. Role skills in team.jsonc select explicit team skill directories. Team and role AGENTS.md and optional AGENTS.local.md are appended after normal context.
Bot-local instructions prefer AGENTS.local.md. Existing memory.local.md stays active until explicit setup --migrate backs it up and renames it. If both exist, only AGENTS.local.md is loaded.

## Asynchronous handoff

Every Bot receives bundled session rules before optional instructions. Inspect the [session] prompt in a preview. Context and skill filters leave these rules in place.
Use --bg --async with --brief or --task for delegated work. Preview with the same flags. A successful launch prints target and watcher IDs and delivery=pending. Record them and yield the user terminal. The watcher waits for readiness and sends once. Startup delivery=blocked keeps the watcher alive for --blocked-timeout seconds (default 300). Resolve the prompt in the original terminal and let the watcher send on idle. Check sent, failed or unknown and the watcher output on notification. Verify original state before resending.
Inside hc, delivery-only watchers stay silent on success and send [DISPATCH] on failure. Accept the direct assignee\u2019s verified result or escalated blocker. Team leaders own internal handoffs. Only when a direct assignee lacks a reply channel, repeat --watch <file> for agreed new handoff files in existing directories. After delivery the file watcher exits on the first nonempty file, blocked/error state or target exit. Without files it ends after delivery. Verify evidence and clean up both owned terminals. Normal --bg retains synchronous task delivery.

## Local configuration

Edit the caller's \`.herdr-bots/config.local.jsonc\`. Use \`extends\` for one or more parent files, \`routes\` for task types, \`defaults\` for context and skills, and \`bots.<name>\` for overrides. The following example enables one project skill for the reviewer.
\`\`\`jsonc
{
  "extends": "./config.example.jsonc",
  "defaults": { "skills": { "cwd": false } },
  "bots": { "reviewer": { "route": { "cli": "pi" }, "skills": { "cwd": ["code-review"] } } }
}
\`\`\`
- Project trust: set trustedRoots in the caller config to directories you trust, relative to the declaring file or absolute. Later lists replace earlier ones. defaults.trust, exact bot trust, then team role trust select inherit (roots, then CLI default), always (all cwd) or never (skip gated resources). Pi uses --approve or --no-approve for this process only. Inspect cliCommand.trust and bots doctor. Native-only adapters warn on grants and reject never. Tool approval, ro mode and sandbox stay separate.
- Later files replace entire route entries and individual context/skills scopes. Inspect \`config.chain\`, \`config.sources\` and \`route.routingFile\` with \`bots resolve <bot-ref> --json\`.
- For legacy routing.jsonc and top-level filters, run \`bots doctor\` and \`bots setup --migrate\`. Existing local settings are backed up under runtime/. The old routing file remains available to other workspaces.
- Scopes: \`cwd\` (working directory), \`bot\` (role), \`repo\` (saved repo memory). Each \`context\` value is boolean. Each \`skills\` value is true, false, or an array of skill directory names ([] disables the source).
- Exact \`bots["<bot-ref>"]\` settings override workspace defaults by scope. Omitted scopes preserve discovery defaults. Check the selected paths with \`bots resolve <bot-ref> --cwd <dir>\`. Native discovery varies by CLI.
- \`bots setup\` refreshes offline JSON schemas in \`runtime/schemas/\` and preserves existing settings.

## Home Resolution Order (Zero Implicit Global State)

1. Explicit \`--home <dir>\` or \`-g/--global\` (mutually exclusive; \`-g/--global\` selects \`~/.herdr-bots/\`). Paths ending with \`.herdr-bots\`, e.g. \`~/.config/.herdr-bots\`, resolve to their parent workspace.
2. Process-scoped \`$HERDR_BOTS_HOME\` (automatically propagated into every bot launched by \`bots run\`, including \`--bg\` over \`hc\`)
3. Nearest ancestor of current \`cwd\` containing \`.herdr-bots/\`; the personal workspace at \`~/.herdr-bots/\` is skipped for ordinary projects and selected implicitly only from inside \`~/.herdr-bots/\`

## Cross-Repo Bot Addressing (\`<bot-ref>\`)

- \`reviewer\` \u2014 bot in current workspace
- \`coord:reviewer\` \u2014 bot in peer alias \`coord\` from \`.herdr-bots/peers.jsonc\` or \`peers.local.jsonc\`
- \`../coordinator-home:reviewer\` or \`~/.config/.herdr-bots:reviewer\` \u2014 bot in an explicit workspace path

## Write Permission Boundary (by caller \`cwd\`)

- **Tracked \`bots/<name>/\` writes** (\`bots doc write\`, \`bots init\` without \`--local\`): permitted **only** when invoked from inside the repository that owns that bot. For the personal workspace, this means inside \`~/.herdr-bots/\`, not anywhere under the home directory.
- **Local memory writes** (\`bots memory write\` -> \`AGENTS.local.md\`, \`bots repo write\` -> \`.herdr-bots/repos/\`): permitted from any workspace.

## CLI adapters

Use \`bots adapters --json\` to inspect names, binaries, sources and capabilities. The caller's workspace adapters override built-ins. Review these modules before discovery or dry runs because Node executes their code. See [How to adapt a new CLI](${adapterGuide.href}) for the contract and examples.

## Commands

\`\`\`sh
bots setup [--home <dir> | -g|--global] [--extends <configPath> | --migrate] [--ignore-repos] [--with-console] [--with-coordinator]
bots uninstall -g|--global [--bin-dir <dir>] [--json]
bots team ls [--home <dir> | -g|--global] [--json]
bots team show <team> [--home <dir> | -g|--global] [--json]
bots team init <team> [--home <dir> | -g|--global] [--bot <bot-ref>] [--local]
bots team resolve <team> [--home <dir> | -g|--global] [--role <role>] [--cwd <dir>] [--json]
bots team run <team> [--home <dir> | -g|--global] [--cwd <dir>] [--bg ...]
bots resolve --role <role> [--home <dir> | -g|--global] [--cwd <dir>] [--bg ...] [--json]
bots run --role <role> [--home <dir> | -g|--global] [--cwd <dir>] [--bg ...]
bots console [--home <dir> | -g|--global] [--cwd <dir>] [--bot <bot-ref>] [--resolve] [--json] [--bg ...]
bots coord [--home <dir> | -g|--global] [--cwd <dir>] [--bot <bot-ref>] [--resolve] [--json] [--bg ...]
bots ls [--home <dir> | -g|--global] [--json]
bots peers [--home <dir> | -g|--global] [--json]
bots adapters [--home <dir> | -g|--global] [--json]
bots doctor [--home <dir> | -g|--global] [--json]

bots resolve <bot-ref> [--home <dir> | -g|--global] [--cwd <dir>] [--repo <path> | --no-repo] [--bg] [--scope <slug>] [--brief <file>] [--fallback [N]] [--json]
bots run <bot-ref> [--home <dir> | -g|--global] [--cwd <dir>] [--repo <path> | --no-repo] [--mode ro|rw] [--cli <c>] [--model <m>] [--fallback [N]]
bots run <bot-ref> --bg [--async [--blocked-timeout <seconds>] [--watch <file>...]] --cwd <worktree> --scope <slug> --brief <abs-brief-path> [--name <t>] [--task "<summary>"]

bots repo ls [--home <dir> | -g|--global] [--json]
bots repo path [--home <dir> | -g|--global] [--cwd <dir> | --repo <path>] [--json]
bots repo read [--home <dir> | -g|--global] [--cwd <dir> | --repo <path>] [--file AGENTS.md]
bots repo write [--home <dir> | -g|--global] [--cwd <dir> | --repo <path>] [--file AGENTS.md] [--append] [--content "..."]

bots memory path [<bot-ref>] [--home <dir> | -g|--global] [--file AGENTS.local.md]
bots memory read [<bot-ref>] [--home <dir> | -g|--global] [--file AGENTS.local.md]
bots memory write [<bot-ref>] [--home <dir> | -g|--global] [--file AGENTS.local.md] [--append] [--content "..."]

bots init <name> [--home <dir> | -g|--global] [--template console|coordinator] [--local] [--task-type <type>] [--mode ro|rw] [--spawn allowed|forbidden] [--description "<text>"]
bots doc read <bot-ref> [--home <dir> | -g|--global] [--file AGENTS.md]
bots doc write <bot-ref> [--home <dir> | -g|--global] [--file AGENTS.md] [--append] [--content "..."]
\`\`\`
`;

// src/cli.ts
function readPackageVersion() {
  if ("0.1.0") {
    return "0.1.0";
  }
  try {
    const pkg = JSON.parse(readFileSync8(join11(PACKAGE_ROOT, "package.json"), "utf8"));
    return pkg.version ?? "0.0.0";
  } catch {
    return "0.0.0";
  }
}
function createProgram() {
  const program2 = new Command();
  program2.name("bots").description("Simple Harness, Bots Anywhere \u2014 self-contained .herdr-bots/ runner for herdr-core (hc)").version(readPackageVersion(), "-V, --version", "Show CLI version").option("--skill", "Print full agent usage manual (Markdown)").showHelpAfterError("(add --help for usage information)");
  registerCommands(program2);
  program2.action((opts) => {
    if (opts.skill) {
      process.stdout.write(BOTS_SKILL_MANUAL);
      return;
    }
    program2.outputHelp();
  });
  return program2;
}
async function runCli(argv = process.argv) {
  if (argv.slice(2).length === 1 && argv[2] === "--skill") {
    process.stdout.write(BOTS_SKILL_MANUAL);
    return;
  }
  const program2 = createProgram();
  try {
    await program2.parseAsync(argv);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`${import_picocolors6.default.red("bots:")} ${message}`);
    process.exit(1);
  }
}

// src/entry.ts
await runCli(process.argv);
