# frozen_string_literal: true

# Code that the debugger evaluates runs past breakpoints, as in RubyMine. Otherwise a breakpoint inside a method you
# evaluate stops the program a second time, in the middle of the answer, and the answer never comes.
client = ::DEBUGGER__::ThreadClient
if client.private_method_defined?(:tp_allow_reentry) || client.method_defined?(:tp_allow_reentry)
  # Under the name of a file of the debugger, so that it leaves these lines out of the call stack.
  client.class_eval <<~'RUBY', File.join(File.dirname(client.instance_method(:suspend).source_location[0]), 'ide_kit.rb'), 1
    unless const_defined?(:IdeKitEvaluate, false)
      IdeKitEvaluate = Module.new do
        def tp_allow_reentry(&code)
          before, @ide_kit_evaluating = @ide_kit_evaluating, true
          super
        ensure
          @ide_kit_evaluating = before
        end

        def suspend(event, ...)
          return if @ide_kit_evaluating && event != :trap && event != :pause
          super
        end
      end
      prepend IdeKitEvaluate
    end
  RUBY
end
nil
