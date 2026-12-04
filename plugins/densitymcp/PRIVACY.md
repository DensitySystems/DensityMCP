# Privacy

DensityMCP runs on the computer where the desktop CLI runs. It does not operate a hosted service and it does not add analytics.

The bot token is read from a file you choose, mode 600, and is sent only to Discord as a bot authorization header. Tools refuse to send a message that contains that token. Tool results and error text do not include it.

Org name, seat name, channel ids, member ids, bot templates, and the written rules are stored in `~/.densitymcp/` on that computer.

Message text you ask the connector to send is posted to Discord. Message text the connector reads is returned to the desktop CLI. That CLI's model provider then sees the tool result, under that product's own terms.

Discord also stores the messages, including direct messages. A Discord direct message is not end-to-end encrypted.

The outside-org check is advisory. `human_yes` is a boolean on the tool call. The model can set it. DensityMCP does not ask a person through a separate channel, and it does not issue a one-time code. A later version should require a confirmation the model cannot mint, such as a code the person pastes or an approval on a witness channel. Until then, `human_yes: true` means the model says a person agreed.

To stop the connector, remove it from the desktop CLI and delete `~/.densitymcp/`. Reset the bot token in the Discord Developer Portal if the file was copied.
